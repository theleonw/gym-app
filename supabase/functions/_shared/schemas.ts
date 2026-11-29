import { z } from 'zod';

/** Lo que devuelve el modelo: ejercicios por `exercise_slug` (del catálogo que le pasamos). */
export const llmExerciseSchema = z.object({
  exercise_slug: z.string().min(2),
  target_sets: z.number().int().min(1).max(8),
  warmup_sets: z.number().int().min(0).max(4),
  rep_min: z.number().int().min(1).max(30),
  rep_max: z.number().int().min(1).max(30),
  target_rir: z.number().min(0).max(4),
  rest_seconds: z.number().int().min(30).max(300),
  tempo: z.string().regex(/^[0-9X]{4}$/).nullable(),
  superset_group: z.number().int().min(1).max(10).nullable(),
  notes: z.string().max(300).nullable(),
}).refine((e) => e.rep_min <= e.rep_max, { message: 'rep_min debe ser <= rep_max', path: ['rep_min'] });

export const llmDaySchema = z.object({
  name: z.string().min(1).max(60),
  focus: z.string().max(200),
  weekday: z.number().int().min(1).max(7).nullable(),
  estimated_minutes: z.number().int().min(20).max(180),
  notes: z.string().max(500).nullable(),
  exercises: z.array(llmExerciseSchema).min(3).max(12),
});

export const llmRoutineSchema = z.object({
  name: z.string().min(1).max(80).default('Rutina IronPath'),
  description: z.string().max(800).default(''),
  rationale: z.string().max(1500).default(''),
  weekly_volume_notes: z.string().max(800).default(''),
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
