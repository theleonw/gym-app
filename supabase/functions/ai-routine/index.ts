import { adaptUserPrompt, PROMPT_VERSION, ROUTINE_SYSTEM, routineUserPrompt } from '../_shared/prompts.ts';
import { loadUserContext, recordGeneration } from '../_shared/context.ts';
import { HttpError, handler, json } from '../_shared/http.ts';
import { generateJson, resolveProvider } from '../_shared/llm.ts';
import { llmRoutineSchema, routineRequestSchema, type LlmRoutine } from '../_shared/schemas.ts';
import { adminClient, assertFeature, requireUser, userClient } from '../_shared/supabase.ts';

Deno.serve(
  handler(async (req, body) => {
    const parsed = routineRequestSchema.safeParse(body);
    if (!parsed.success) throw new HttpError(400, 'invalid_request', parsed.error.issues.map((i) => i.message).join('; '));
    const input = parsed.data;

    const sb = userClient(req);
    const user = await requireUser(sb);
    const feature = input.mode === 'generate' ? 'ai_routine_generation' : 'ai_routine_adaptation';
    await assertFeature(sb, feature);

    const ctx = await loadUserContext(sb, user.id);
    if (ctx.catalog.length < 8) {
      throw new HttpError(422, 'catalog_too_small', 'Con tu equipamiento hay muy pocos ejercicios disponibles. Agrega equipamiento en Ajustes.');
    }

    let prompt: string;
    let currentRoutineId: string | null = null;
    let currentName: string | null = null;
    if (input.mode === 'generate') {
      prompt = routineUserPrompt(ctx, input);
    } else {
      currentRoutineId = input.routine_id;
      const { data: routine, error } = await sb
        .from('routines')
        .select('id, name, description, days:routine_days(position, name, focus, weekday, estimated_minutes, exercises:routine_exercises(position, target_sets, warmup_sets, rep_min, rep_max, target_rir, rest_seconds, exercise:exercises(slug, name_es)))')
        .eq('id', input.routine_id)
        .single();
      if (error || !routine) throw new HttpError(404, 'routine_not_found', 'No encontramos la rutina a adaptar.');
      currentName = routine.name as string;
      const since = new Date(Date.now() - 35 * 86_400_000).toISOString().slice(0, 10);
      const [vol, prs, sessions] = await Promise.all([
        sb.from('v_weekly_muscle_volume').select('week_start, muscle_key, effective_sets').eq('user_id', user.id).gte('week_start', since),
        sb.from('personal_records').select('record_type, value, achieved_at, exercise:exercises(name_es)').eq('user_id', user.id).gte('achieved_at', since).limit(30),
        sb.from('workout_sessions').select('local_date, duration_seconds, working_sets, perceived_exertion').eq('user_id', user.id).eq('status', 'completed').gte('local_date', since).order('local_date'),
      ]);
      prompt = adaptUserPrompt(ctx, routine, input, { muscleVolume: vol.data ?? [], recentPRs: prs.data ?? [], recentSessions: sessions.data ?? [] });
    }

    const admin = adminClient();
    const task = input.mode === 'generate' ? 'generate_routine' : 'adapt_routine';
    const inputContext = { request: input, training: ctx.training, equipment: ctx.equipment, catalog_size: ctx.catalog.length };

    let result: Awaited<ReturnType<typeof generateJson<typeof llmRoutineSchema>>>;
    try {
      result = await generateJson({ system: ROUTINE_SYSTEM, prompt, schema: llmRoutineSchema });
    } catch (err) {
      await recordGeneration(admin, {
        user_id: user.id,
        task,
        status: 'failed',
        provider: safeProvider(),
        model: 'unknown',
        prompt_version: PROMPT_VERSION,
        input_context: inputContext,
        error_code: err instanceof HttpError ? err.code : 'internal',
        error_detail: err instanceof Error ? err.message.slice(0, 500) : String(err),
      }).catch(() => undefined);
      throw err;
    }

    const { payload, unresolved } = toSavePayload(result.data, ctx.catalog);
    const generationId = await recordGeneration(admin, {
      user_id: user.id,
      task,
      status: 'succeeded',
      provider: result.provider,
      model: result.model,
      prompt_version: PROMPT_VERSION,
      input_context: inputContext,
      output_json: result.data,
      attempts: result.attempts,
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
      latency_ms: result.latencyMs,
    });

    return json({
      generation_id: generationId,
      rationale: result.data.rationale,
      weekly_volume_notes: result.data.weekly_volume_notes,
      unresolved_exercises: unresolved,
      routine: {
        ...payload,
        name: input.mode === 'adapt' && currentName ? `${currentName} (adaptada)` : payload.name,
        source: 'ai',
        ai_generation_id: generationId,
        parent_routine_id: currentRoutineId,
        activate: true,
        is_template: false,
        mesocycle_id: null,
      },
    });
  }),
);

function safeProvider(): string {
  try {
    return resolveProvider();
  } catch {
    return 'gemini';
  }
}

/** Convierte slugs → ids reales. Los slugs desconocidos se descartan y se informan. */
function toSavePayload(r: LlmRoutine, catalog: { id: string; slug: string }[]) {
  const bySlug = new Map(catalog.map((e) => [e.slug, e.id]));
  const unresolved: string[] = [];
  const days = r.days
    .map((d) => ({
      name: d.name,
      focus: d.focus,
      weekday: d.weekday,
      estimated_minutes: d.estimated_minutes,
      notes: d.notes,
      exercises: d.exercises.flatMap((e) => {
        const id = bySlug.get(e.exercise_slug);
        if (!id) {
          unresolved.push(e.exercise_slug);
          return [];
        }
        return [{
          exercise_id: id,
          target_sets: e.target_sets,
          warmup_sets: e.warmup_sets,
          rep_min: e.rep_min,
          rep_max: e.rep_max,
          target_rir: e.target_rir,
          rest_seconds: e.rest_seconds,
          tempo: e.tempo,
          superset_group: e.superset_group,
          notes: e.notes,
        }];
      }),
    }))
    .filter((d) => d.exercises.length > 0);
  if (days.length === 0) throw new HttpError(502, 'ai_invalid_output', 'La IA no usó ejercicios del catálogo. Intenta de nuevo.');
  return { payload: { name: r.name, description: r.description, days }, unresolved };
}
