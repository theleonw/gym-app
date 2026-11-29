import { FunctionsHttpError } from '@supabase/supabase-js';
import { AppError, toAppError } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { aiRoutineResponseSchema, aiSwapResponseSchema, type AiRoutineResponse, type AiSwapResponse } from '@/domain/routine/routine-schema';

export type AdaptReason = 'fatigue' | 'less_time' | 'lagging_muscle' | 'new_mesocycle' | 'injury' | 'custom';

export interface GenerateRoutineInput {
  mode: 'generate';
  notes?: string;
  days_per_week?: number;
  session_minutes?: number;
  focus_muscles?: string[];
  split_preference?: string;
}

export interface AdaptRoutineInput {
  mode: 'adapt';
  routine_id: string;
  reason: AdaptReason;
  notes?: string;
  focus_muscles?: string[];
  available_minutes?: number;
}

async function invoke<T>(fn: string, body: Record<string, unknown>, parse: (v: unknown) => T): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke(fn, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      let payload: { error?: string; message?: string } = {};
      try {
        payload = (await error.context.json()) as typeof payload;
      } catch {
        /* cuerpo no JSON */
      }
      const appErr = toAppError({ message: payload.error ?? payload.message ?? error.message, status: error.context.status });
      if (appErr.code !== 'unknown') throw appErr;
      throw new AppError('ai_failed', payload.message ?? 'La IA no pudo completar la solicitud. Intenta de nuevo.', { cause: error, retryable: true });
    }
    throw toAppError(error);
  }
  try {
    return parse(data);
  } catch (err) {
    throw new AppError('ai_failed', 'La IA devolvió una respuesta inválida. Intenta de nuevo.', { cause: err, retryable: true });
  }
}

export const aiService = {
  generateRoutine(input: GenerateRoutineInput | AdaptRoutineInput): Promise<AiRoutineResponse> {
    return invoke('ai-routine', { ...input }, (v) => aiRoutineResponseSchema.parse(v));
  },

  swapExercise(input: { workout_exercise_name: string; exercise_id: string; reason: string; session_id?: string }): Promise<AiSwapResponse> {
    return invoke('ai-swap-exercise', { ...input }, (v) => aiSwapResponseSchema.parse(v));
  },
};
