import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { HttpError } from './http.ts';

export type Provider = 'gemini' | 'anthropic';

export interface LlmResult<T> {
  data: T;
  provider: Provider;
  model: string;
  attempts: number;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number;
}

export function resolveProvider(): Provider {
  const explicit = Deno.env.get('AI_PROVIDER');
  if (explicit === 'gemini' || explicit === 'anthropic') return explicit;
  if (Deno.env.get('GEMINI_API_KEY')) return 'gemini';
  if (Deno.env.get('ANTHROPIC_API_KEY')) return 'anthropic';
  throw new HttpError(503, 'ai_not_configured', 'Falta configurar GEMINI_API_KEY (o ANTHROPIC_API_KEY) en los secrets de Supabase.');
}

/**
 * Pide JSON estructurado al modelo y lo valida con Zod. Si la validación falla,
 * reintenta mandando los errores como feedback (máx. `maxAttempts`).
 */
export async function generateJson<S extends z.ZodType>(opts: {
  system: string;
  prompt: string;
  schema: S;
  maxAttempts?: number;
  maxOutputTokens?: number;
}): Promise<LlmResult<z.infer<S>>> {
  const provider = resolveProvider();
  const started = Date.now();
  const maxAttempts = opts.maxAttempts ?? 3;
  let feedback = '';
  let inTok = 0;
  let outTok = 0;
  let model = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const prompt = feedback
      ? `${opts.prompt}\n\nTu respuesta anterior no pasó la validación. Corrige estos errores y devuelve el JSON completo:\n${feedback}`
      : opts.prompt;
    let raw: unknown;
    try {
      if (provider === 'gemini') {
        const r = await callGemini(opts.system, prompt, opts.schema, opts.maxOutputTokens ?? 16000);
        raw = r.data;
        model = r.model;
        inTok += r.inputTokens ?? 0;
        outTok += r.outputTokens ?? 0;
      } else {
        const r = await callAnthropic(opts.system, prompt, opts.schema, opts.maxOutputTokens ?? 16000);
        raw = r.data;
        model = r.model;
        inTok += r.inputTokens ?? 0;
        outTok += r.outputTokens ?? 0;
      }
    } catch (err) {
      if (err instanceof HttpError && err.status < 500) throw err;
      if (attempt === maxAttempts) throw err;
      feedback = '';
      continue;
    }
    const parsed = opts.schema.safeParse(raw);
    if (parsed.success) {
      return { data: parsed.data, provider, model, attempts: attempt, inputTokens: inTok || null, outputTokens: outTok || null, latencyMs: Date.now() - started };
    }
    feedback = parsed.error.issues.slice(0, 15).map((i) => `- ${i.path.join('.')}: ${i.message}`).join('\n');
  }
  throw new HttpError(502, 'ai_invalid_output', 'La IA no devolvió una rutina válida tras varios intentos. Intenta de nuevo.');
}

// ------------------------------------------------------------------ Gemini (REST)
let geminiModelCache: string | null = null;

/** Usa GEMINI_MODEL si existe; si no, elige el modelo "flash" más reciente que soporte generateContent. */
async function geminiModel(key: string): Promise<string> {
  const configured = Deno.env.get('GEMINI_MODEL');
  if (configured) return configured;
  if (geminiModelCache) return geminiModelCache;
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
  if (!res.ok) throw new HttpError(503, 'ai_not_configured', `No se pudo listar modelos de Gemini (HTTP ${res.status}). Revisa GEMINI_API_KEY.`);
  const body = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const candidates = (body.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n));
  candidates.sort((a, b) => parseFloat(b.split('-')[1] ?? '0') - parseFloat(a.split('-')[1] ?? '0'));
  const pick = candidates[0] ?? (body.models ?? []).map((m) => m.name.replace(/^models\//, '')).find((n) => n.startsWith('gemini') && n.includes('flash'));
  if (!pick) throw new HttpError(503, 'ai_not_configured', 'No hay un modelo Gemini disponible. Define GEMINI_MODEL en los secrets.');
  geminiModelCache = pick;
  return pick;
}

async function callGemini(system: string, prompt: string, schema: z.ZodType, maxOutputTokens: number) {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new HttpError(503, 'ai_not_configured', 'Falta GEMINI_API_KEY en los secrets de Supabase.');
  const model = await geminiModel(key);
  const jsonSchema = z.toJSONSchema(schema, { target: 'draft-2020-12', unrepresentable: 'any' });
  delete (jsonSchema as Record<string, unknown>).$schema;

  const send = (withSchema: boolean) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(withSchema ? { responseJsonSchema: jsonSchema } : {}),
          maxOutputTokens,
          temperature: 0.6,
        },
      }),
      signal: AbortSignal.timeout(120_000),
    });

  let res = await send(true);
  // Si el modelo no acepta el schema (400), se reintenta solo con JSON: Zod valida igual después.
  if (res.status === 400) res = await send(false);
  if (res.status === 429) throw new HttpError(429, 'ai_rate_limited', 'La IA está saturada. Intenta en un minuto.');
  if (res.status === 401 || res.status === 403) throw new HttpError(503, 'ai_not_configured', 'GEMINI_API_KEY inválida.');
  if (!res.ok) throw new HttpError(502, 'ai_upstream', `Gemini respondió HTTP ${res.status}`);

  const body = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  };
  const cand = body.candidates?.[0];
  if (cand?.finishReason === 'SAFETY') throw new HttpError(422, 'ai_refused', 'La IA rechazó la solicitud. Reformula las notas.');
  const text = cand?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  return {
    data: parseJsonLoose(text),
    model,
    inputTokens: body.usageMetadata?.promptTokenCount ?? null,
    outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
  };
}

// ------------------------------------------------------------------ Anthropic (SDK oficial)
async function callAnthropic(system: string, prompt: string, schema: z.ZodType, maxTokens: number) {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) throw new HttpError(503, 'ai_not_configured', 'Falta ANTHROPIC_API_KEY en los secrets de Supabase.');
  const model = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-opus-5-5';
  const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 140_000 });
  try {
    const response = await client.messages.parse({
      model,
      max_tokens: maxTokens,
      system,
      output_config: { effort: 'medium', format: zodOutputFormat(schema) },
      messages: [{ role: 'user', content: prompt }],
    });
    if (response.stop_reason === 'refusal') throw new HttpError(422, 'ai_refused', 'La IA rechazó la solicitud. Reformula las notas.');
    if (response.stop_reason === 'max_tokens') throw new HttpError(502, 'ai_truncated', 'La respuesta de la IA quedó incompleta.');
    return {
      data: response.parsed_output,
      model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, 'ai_rate_limited', 'La IA está saturada. Intenta en un minuto.');
    if (err instanceof Anthropic.AuthenticationError) throw new HttpError(503, 'ai_not_configured', 'ANTHROPIC_API_KEY inválida.');
    if (err instanceof Anthropic.APIError) throw new HttpError(502, 'ai_upstream', `Anthropic respondió HTTP ${err.status}`);
    throw err;
  }
}

/** Acepta JSON puro o envuelto en ```json ... ```. */
function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        /* cae abajo */
      }
    }
    return null;
  }
}
