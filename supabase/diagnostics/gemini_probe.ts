// Sonda de diagnóstico: reproduce la generación de rutina con el contexto real del primer usuario
// y mide cada modelo/configuración de Gemini. No imprime claves ni datos personales.
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { loadUserContext } from '../functions/_shared/context.ts';
import { ROUTINE_SYSTEM, routineUserPrompt } from '../functions/_shared/prompts.ts';
import { llmRoutineSchema } from '../functions/_shared/schemas.ts';
import { geminiModels, generateJson, simplifySchema } from '../functions/_shared/llm.ts';

const key = Deno.env.get('GEMINI_API_KEY') ?? '';
if (!key) {
  console.log('Sin GEMINI_API_KEY en los secrets de GitHub: no se puede sondear.');
  Deno.exit(0);
}
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const { data: prof } = await admin.from('profiles').select('id').order('created_at').limit(1).single();
const ctx = await loadUserContext(admin, prof!.id as string);
const prompt = routineUserPrompt(ctx, {});
console.log(`GEMINI_MODEL configurado: ${Deno.env.get('GEMINI_MODEL') ? 'sí (' + Deno.env.get('GEMINI_MODEL') + ')' : 'no'}`);
console.log(`Catálogo: ${ctx.catalog.length} ejercicios · prompt: ${prompt.length} caracteres · system: ${ROUTINE_SYSTEM.length}`);

const list = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
const models = list.ok ? (((await list.json()) as { models: { name: string }[] }).models ?? []).map((m) => m.name.replace('models/', '')).filter((n) => /flash/.test(n)) : [];
console.log(`Modelos flash disponibles: ${models.join(', ') || `(error ${list.status})`}`);

console.log(`Orden de modelos que usará la función: ${(await geminiModels(key)).join(' → ')}`);
const t1 = Date.now();
try {
  const r = await generateJson({ system: ROUTINE_SYSTEM, prompt, schema: llmRoutineSchema });
  console.log(`EXTREMO A EXTREMO: OK con ${r.model} en ${Date.now() - t1} ms, ${r.attempts} intento(s), ${r.data.days.length} días, tokens out=${r.outputTokens}`);
} catch (e) {
  console.log(`EXTREMO A EXTREMO: FALLÓ tras ${Date.now() - t1} ms: ${(e as Error).message}`);
}

if (Deno.env.get('PROBE_ALL') !== '1') Deno.exit(0);
const jsonSchema = simplifySchema(z.toJSONSchema(llmRoutineSchema, { target: 'draft-2020-12', unrepresentable: 'any', io: 'input' }));

const shaped = `${prompt}\n\nResponde SOLO con un objeto JSON que cumpla este JSON Schema (incluye todas las propiedades "required"):\n${JSON.stringify(jsonSchema)}`;
const variants: { model: string; schema: boolean; thinking: Record<string, unknown> | null }[] = [
  { model: 'gemini-3.5-flash', schema: false, thinking: { thinkingLevel: 'low' } },
  { model: 'gemini-3.5-flash', schema: false, thinking: { thinkingLevel: 'minimal' } },
  { model: 'gemini-3.5-flash-lite', schema: false, thinking: { thinkingLevel: 'minimal' } },
  { model: 'gemini-3.1-flash-lite', schema: false, thinking: { thinkingLevel: 'minimal' } },
  { model: 'gemini-flash-lite-latest', schema: false, thinking: null },
  { model: 'gemini-3.8-flash', schema: false, thinking: { thinkingLevel: 'minimal' } },
  { model: 'gemini-flash-latest', schema: false, thinking: null },
];
await Promise.all(variants.map(async (v) => {
  const t0 = Date.now();
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${v.model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: ROUTINE_SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: v.schema ? prompt : shaped }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          ...(v.schema ? { responseJsonSchema: jsonSchema } : {}),
          maxOutputTokens: 12000,
          temperature: 0.6,
          ...(v.thinking ? { thinkingConfig: v.thinking } : {}),
        },
      }),
      signal: AbortSignal.timeout(100_000),
    });
    const ms = Date.now() - t0;
    if (!res.ok) {
      console.log(`${v.model} ${JSON.stringify(v.thinking)} → HTTP ${res.status} en ${ms} ms: ${(await res.text()).slice(0, 160)}`);
      return;
    }
    const body = await res.json();
    const cand = body.candidates?.[0];
    const text = (cand?.content?.parts ?? []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('');
    let parsedOk = 'json inválido';
    try {
      const r = llmRoutineSchema.safeParse(JSON.parse(text));
      parsedOk = r.success ? `válida (${r.data.days.length} días)` : `zod: ${r.error.issues.slice(0, 3).map((i) => i.path.join('.') + ' ' + i.message).join(' | ')}`;
    } catch { /* json inválido */ }
    const u = body.usageMetadata ?? {};
    console.log(`${v.model} ${JSON.stringify(v.thinking)} → ${ms} ms · finish=${cand?.finishReason} · tokens in=${u.promptTokenCount} out=${u.candidatesTokenCount} thoughts=${u.thoughtsTokenCount ?? 0} · ${text.length} chars · ${parsedOk}`);
    console.log(`   cola: ${JSON.stringify(text.slice(-120))}`);
  } catch (e) {
    console.log(`${v.model} ${JSON.stringify(v.thinking)} → excepción tras ${Date.now() - t0} ms: ${(e as Error).name} ${(e as Error).message.slice(0, 120)}`);
  }
}));
