import { z } from 'zod';

/**
 * Contrato de una rutina generada/adaptada por la IA, ya resuelta a IDs del catálogo.
 * Es exactamente el payload que acepta la RPC `save_routine`.
 * La Edge Function valida la salida del modelo con un schema equivalente (supabase/functions/_shared/schemas.ts)
 * y el cliente la vuelve a validar aquí antes de mostrarla o guardarla.
 */
export const routineExerciseSchema = z.object({
  exercise_id: z.uuid(),
  target_sets: z.number().int().min(1).max(12),
  warmup_sets: z.number().int().min(0).max(6).default(0),
  rep_min: z.number().int().min(1).max(100),
  rep_max: z.number().int().min(1).max(100),
  target_rir: z.number().min(0).max(6).nullable().default(null),
  rest_seconds: z.number().int().min(10).max(900),
  tempo: z.string().regex(/^[0-9X]{4}$/).nullable().default(null),
  superset_group: z.number().int().min(1).max(20).nullable().default(null),
  notes: z.string().max(1000).nullable().default(null),
}).refine((e) => e.rep_min <= e.rep_max, { message: 'rep_min debe ser ≤ rep_max', path: ['rep_min'] });

export const routineDaySchema = z.object({
  name: z.string().min(1).max(80),
  focus: z.string().max(300).nullable().default(null),
  weekday: z.number().int().min(1).max(7).nullable().default(null),
  estimated_minutes: z.number().int().min(10).max(300).nullable().default(null),
  notes: z.string().max(2000).nullable().default(null),
  exercises: z.array(routineExerciseSchema).min(1).max(15),
});

export const routinePayloadSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).nullable().default(null),
  source: z.enum(['ai', 'manual', 'template', 'imported']).default('manual'),
  mesocycle_id: z.uuid().nullable().default(null),
  parent_routine_id: z.uuid().nullable().default(null),
  ai_generation_id: z.uuid().nullable().default(null),
  activate: z.boolean().default(false),
  is_template: z.boolean().default(false),
  days: z.array(routineDaySchema).min(1).max(7),
});

export type RoutinePayload = z.infer<typeof routinePayloadSchema>;
export type RoutinePayloadInput = z.input<typeof routinePayloadSchema>;

/** Respuesta de la Edge Function `ai-routine`. */
export const aiRoutineResponseSchema = z.object({
  generation_id: z.uuid(),
  rationale: z.string(),
  weekly_volume_notes: z.string().nullable().default(null),
  routine: routinePayloadSchema,
  unresolved_exercises: z.array(z.string()).default([]),
});
export type AiRoutineResponse = z.infer<typeof aiRoutineResponseSchema>;

/** Respuesta de la Edge Function `ai-swap-exercise`. */
export const aiSwapResponseSchema = z.object({
  generation_id: z.uuid(),
  options: z
    .array(
      z.object({
        exercise_id: z.uuid(),
        reason: z.string(),
        suggested_weight_note: z.string().nullable().default(null),
      }),
    )
    .min(1)
    .max(3),
});
export type AiSwapResponse = z.infer<typeof aiSwapResponseSchema>;
