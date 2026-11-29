import { recordGeneration } from '../_shared/context.ts';
import { HttpError, handler, json } from '../_shared/http.ts';
import { generateJson } from '../_shared/llm.ts';
import { SWAP_SYSTEM } from '../_shared/prompts.ts';
import { llmSwapSchema, swapInputSchema } from '../_shared/schemas.ts';
import { adminClient, assertFeature, requireUser, userClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req, body) => {
    const parsed = swapInputSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'invalid_request', 'Solicitud inválida');
    const input = parsed.data;

    const sb = userClient(req);
    const user = await requireUser(sb);
    await assertFeature(sb, 'ai_exercise_swap');

    const { data: original, error } = await sb
      .from('exercises')
      .select('id, slug, name_es, movement_pattern, exercise_muscles(muscle_key, role), exercise_equipment(equipment_key)')
      .eq('id', input.exercise_id)
      .single();
    if (error || !original) throw new HttpError(404, 'exercise_not_found', 'Ejercicio no encontrado');

    // Candidatos ya filtrados por equipamiento y lesiones con la misma RPC que usa la app.
    const { data: candidates, error: candErr } = await sb.rpc('suggest_exercise_alternatives', { p_exercise_id: input.exercise_id, p_limit: 15 });
    if (candErr) throw candErr;
    const list = (candidates ?? []) as { exercise_id: string; name_es: string; movement_pattern: string; equipment_available: boolean; score: number }[];
    if (list.length === 0) throw new HttpError(422, 'no_alternatives', 'No hay alternativas con tu equipamiento.');

    const { data: slugs } = await sb.from('exercises').select('id, slug').in('id', list.map((c) => c.exercise_id));
    const slugById = new Map((slugs ?? []).map((s: { id: string; slug: string }) => [s.id, s.slug]));
    const idBySlug = new Map((slugs ?? []).map((s: { id: string; slug: string }) => [s.slug, s.id]));

    const prompt = `EJERCICIO ORIGINAL: ${original.name_es} (patrón ${original.movement_pattern}; músculos ${(original.exercise_muscles as { muscle_key: string; role: string }[]).map((m) => `${m.muscle_key}:${m.role}`).join(', ')})
MOTIVO DEL CAMBIO: ${input.reason}

CANDIDATOS (slug | nombre | patrón | equipo disponible):
${list.map((c) => `${slugById.get(c.exercise_id)} | ${c.name_es} | ${c.movement_pattern} | ${c.equipment_available ? 'sí' : 'no'}`).join('\n')}`;

    const result = await generateJson({ system: SWAP_SYSTEM, prompt, schema: llmSwapSchema, maxOutputTokens: 2000 });
    const options = result.data.options
      .map((o) => ({ exercise_id: idBySlug.get(o.exercise_slug), reason: o.reason, suggested_weight_note: o.suggested_weight_note }))
      .filter((o): o is { exercise_id: string; reason: string; suggested_weight_note: string | null } => Boolean(o.exercise_id));
    if (options.length === 0) throw new HttpError(502, 'ai_invalid_output', 'La IA no eligió alternativas válidas.');

    const generationId = await recordGeneration(adminClient(), {
      user_id: user.id,
      task: 'swap_exercise',
      status: 'succeeded',
      provider: result.provider,
      model: result.model,
      prompt_version: 'swap-v1',
      input_context: { request: input, candidates: list.length },
      output_json: result.data,
      attempts: result.attempts,
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
      latency_ms: result.latencyMs,
    });

    return json({ generation_id: generationId, options });
  }),
);
