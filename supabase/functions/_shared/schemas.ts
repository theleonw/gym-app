import { z } from 'zod';

/** Lo que devuelve el modelo: ejercicios por `exercise_slug` (del catálogo que le pasamos). */
/** Entero acotado: si el modelo se pasa un poco (p. ej. plancha de 45 "reps") se ajusta en vez de fallar. */
const clampInt = (min: number, max: number) => z.number().transform((v) => Math.min(max, Math.max(min, Math.round(v))));
const clampNum = (min: number, max: number) => z.number().transform((v) => Math.min(max, Math.max(min, v)));
/** Tempo tipo "3-0-1-1" o "3011": se normaliza a 4 caracteres o se descarta. */
const tempoSchema = z
  .string()
  .nullable()
  .optional()
  .transform((t) => {
    const c = (t ?? '').toUpperCase().replace(/[^0-9X]/g, '');
    return c.length === 4 ? c : null;
  });

/** Lo que devuelve el modelo: ejercicios por `exercise_slug` (del catálogo que le pasamos). */
export const llmExerciseSchema = z
  .object({
    exercise_slug: z.string().min(2),
    target_sets: clampInt(1, 8),
    warmup_sets: clampInt(0, 4).default(0),
    rep_min: clampInt(1, 100),
    rep_max: clampInt(1, 100),
    target_rir: clampNum(0, 4).default(2),
    rest_seconds: clampInt(30, 300),
    tempo: tempoSchema,
    superset_group: clampInt(1, 10).nullable().optional().transform((v) => v ?? null),
    notes: z.string().nullable().optional().transform((v) => (v ? v.slice(0, 300) : null)),
  })
  .transform((e) => (e.rep_min > e.rep_max ? { ...e, rep_min: e.rep_max, rep_max: e.rep_min } : e));

export const llmDaySchema = z.object({
  name: z.string().min(1).transform((v) => v.slice(0, 60)),
  focus: z.string().default('').transform((v) => v.slice(0, 200)),
  weekday: clampInt(1, 7).nullable().optional().transform((v) => v ?? null),
  estimated_minutes: clampInt(20, 180).default(60),
  notes: z.string().nullable().optional().transform((v) => (v ? v.slice(0, 500) : null)),
  exercises: z.array(llmExerciseSchema).min(3).max(12),
});

export const llmRoutineSchema = z.object({
  name: z.string().min(1).default('Rutina IronPath').transform((v) => v.slice(0, 80)),
  description: z.string().default('').transform((v) => v.slice(0, 800)),
  rationale: z.string().default('').transform((v) => v.slice(0, 1500)),
  weekly_volume_notes: z.string().default('').transform((v) => v.slice(0, 800)),
  days: z.array(llmDaySchema).min(1).max(7),
});
export type LlmRoutine = z.infer<typeof llmRoutineSchema>;

export const llmSwapSchema = z.object({
  options: z
    .array(
      z.object({
        exercise_slug: z.string(),
        reason: z.string().max(300),
        suggested_weight_note: z.string().max(200).nullable(),
      }),
    )
    .min(1)
    .max(3),
});
export type LlmSwap = z.infer<typeof llmSwapSchema>;

export const generateInputSchema = z.object({
  mode: z.literal('generate'),
  notes: z.string().max(1000).optional(),
  days_per_week: z.number().int().min(1).max(7).optional(),
  session_minutes: z.number().int().min(20).max(180).optional(),
  focus_muscles: z.array(z.string()).max(25).optional(),
  split_preference: z.string().max(100).optional(),
});

export const adaptInputSchema = z.object({
  mode: z.literal('adapt'),
  routine_id: z.uuid(),
  reason: z.enum(['fatigue', 'less_time', 'lagging_muscle', 'new_mesocycle', 'injury', 'custom']),
  notes: z.string().max(1000).optional(),
  focus_muscles: z.array(z.string()).max(25).optional(),
  available_minutes: z.number().int().min(20).max(180).optional(),
});

export const routineRequestSchema = z.discriminatedUnion('mode', [generateInputSchema, adaptInputSchema]);

export const swapInputSchema = z.object({
  exercise_id: z.uuid(),
  workout_exercise_name: z.string().max(120).optional(),
  reason: z.string().max(300),
  session_id: z.uuid().optional(),
});
