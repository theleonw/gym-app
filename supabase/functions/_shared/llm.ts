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
  // Las Edge Functions se cortan a ~150 s: todo (reintentos incluidos) debe terminar antes.
  const deadline = started + 135_000;
  const maxAttempts = opts.maxAttempts ?? 3;
  let feedback = '';
  let inTok = 0;
  let outTok = 0;
  let model = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (attempt > 1 && Date.now() > deadline - 30_000) break;
    const prompt = feedback
      ? `${opts.prompt}\n\nTu respuesta anterior no pasó la validación. Corrige estos errores y devuelve el JSON completo:\n${feedback}`
      : opts.prompt;
    let raw: unknown;
    try {
      if (provider === 'gemini') {
        const r = await callGemini(opts.system, prompt, opts.schema, opts.maxOutputTokens ?? 12000, deadline);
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
      if (err instanceof HttpError && (err.status < 500 || err.code === 'ai_unavailable')) throw err;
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
let geminiModelsCache: string[] | null = null;

/** Medidos con el prompt real (nov 2026): 3.1-flash-lite ~6 s, flash-lite-latest ~13 s; 3.5-flash 55-70 s en hora pico. */
const GEMINI_PROVEN = ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.5-flash'];

const flashVersion = (n: string) => parseFloat(n.split('-')[1] ?? '0');

/**
 * Lista de modelos a probar, en orden: GEMINI_MODEL (si existe), el Flash estable más reciente que tenga la clave,
 * el alias gemini-flash-latest, el Flash anterior, el Flash-Lite más reciente y gemini-2.5-flash como último recurso.
 * Google retira modelos viejos para claves nuevas (404), así que se eligen de la lista real de la clave.
 */
export async function geminiModels(key: string): Promise<string[]> {
  const configured = Deno.env.get('GEMINI_MODEL');
  if (geminiModelsCache) return geminiModelsCache;
  let available: string[] = [];
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10_000) });
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new HttpError(503, 'ai_not_configured', 'GEMINI_API_KEY inválida.');
    if (res.ok) {
      const body = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
      available = (body.models ?? []).filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace(/^models\//, ''));
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
  }
  const flashes = available.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((x, y) => flashVersion(y) - flashVersion(x));
  const lites = available.filter((n) => /^gemini-\d+(\.\d+)?-flash-lite$/.test(n)).sort((x, y) => flashVersion(y) - flashVersion(x));
  const fallback = available.length ? [] : ['gemini-flash-latest', 'gemini-2.5-flash'];
  const list = [
    ...new Set(
      [
        configured,
        // Los recién lanzados suelen estar saturados (503 tras 30-40 s); primero los ya asentados y rápidos.
        ...GEMINI_PROVEN.filter((m) => available.includes(m)),
        flashes[0],
        available.includes('gemini-flash-latest') ? 'gemini-flash-latest' : null,
        lites[0],
        available.includes('gemini-2.5-flash') ? 'gemini-2.5-flash' : null,
        ...fallback,
      ].filter(
        (m): m is string => !!m,
      ),
    ),
  ];
  if (!list.length) throw new HttpError(503, 'ai_not_configured', 'No hay un modelo Gemini disponible. Define GEMINI_MODEL en los secrets.');
  geminiModelsCache = list;
  return list;
}

/**
 * Gemini rechaza esquemas con muchas restricciones ("too many states"). Se le manda solo la forma
 * (tipos, propiedades, requeridos, enums); los límites los valida Zod después.
 */
export function simplifySchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(simplifySchema);
  if (!node || typeof node !== 'object') return node;
  const drop = new Set(['maxLength', 'minLength', 'pattern', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minItems', 'maxItems', 'format', '$schema', 'additionalProperties']);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) if (!drop.has(k)) out[k] = simplifySchema(v);
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function callGemini(system: string, prompt: string, schema: z.ZodType, maxOutputTokens: number, deadline: number) {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new HttpError(503, 'ai_not_configured', 'Falta GEMINI_API_KEY en los secrets de Supabase.');
  const models = await geminiModels(key);
  const jsonSchema = simplifySchema(z.toJSONSchema(schema, { target: 'draft-2020-12', unrepresentable: 'any', io: 'input' }));

  // Sin "pensamiento" la rutina sale en ~10-20 s en vez de 60-90 s; para este JSON estructurado no aporta.
  const thinking = (model: string) =>
    /^gemini-2\.5-flash/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : /^gemini-(\d|flash)/.test(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : {};

  // Medido: con responseJsonSchema la decodificación restringida tarda >40 s; en modo JSON libre ~13 s.
  // Por eso la forma va como texto en el prompt y Zod valida (con reintento y feedback si falla).
  const shapedPrompt = `${prompt}\n\nResponde SOLO con un objeto JSON que cumpla este JSON Schema (incluye todas las propiedades "required"):\n${JSON.stringify(jsonSchema)}`;

  const send = (model: string, withSchema: boolean) =>
    fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: withSchema ? prompt : shapedPrompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(withSchema ? { responseJsonSchema: jsonSchema } : {}),
          maxOutputTokens,
          temperature: 0.6,
          ...thinking(model),
        },
      }),
      signal: AbortSignal.timeout(Math.max(5_000, Math.min(40_000, deadline - Date.now()))),
    });

  let lastStatus = 0;
  const tried: string[] = [];
  for (const [i, model] of models.entries()) {
    if (Date.now() > deadline - 20_000) break;
    let res: Response;
    try {
      res = await send(model, false);
    } catch {
      lastStatus = 504; // timeout o red: probar el siguiente modelo
      tried.push(`${model}:timeout`);
      console.warn(`Gemini ${model} no respondió a tiempo; probando el siguiente modelo`);
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new HttpError(503, 'ai_not_configured', 'GEMINI_API_KEY inválida o sin permisos.');
    if (res.status === 404) {
      lastStatus = 404;
      tried.push(`${model}:404`);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      lastStatus = res.status;
      tried.push(`${model}:${res.status}`);
      console.warn(`Gemini ${model} respondió ${res.status}; probando el siguiente modelo`);
      if (i < models.length - 1) await sleep(800);
      continue;
    }
    if (!res.ok) {
      // 400 u otro error del modelo: se anota y se prueba el siguiente.
      lastStatus = res.status;
      tried.push(`${model}:${res.status}`);
      console.warn(`Gemini ${model} respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
      continue;
    }

    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const cand = body.candidates?.[0];
    if (cand?.finishReason === 'SAFETY') throw new HttpError(422, 'ai_refused', 'La IA rechazó la solicitud. Reformula las notas.');
    const text = cand?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? '').join('') ?? '';
    return {
      data: parseJsonLoose(text),
      model,
      inputTokens: body.usageMetadata?.promptTokenCount ?? null,
      outputTokens: body.usageMetadata?.candidatesTokenCount ?? null,
    };
  }
  const detail = tried.length ? ` [${tried.join(', ')}]` : '';
  if (lastStatus === 429) throw new HttpError(429, 'ai_rate_limited', `Alcanzaste el límite gratuito de Gemini por minuto. Espera un minuto e intenta de nuevo.${detail}`);
  throw new HttpError(503, 'ai_unavailable', `La IA no está disponible en este momento. Intenta de nuevo en unos minutos.${detail}`);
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
