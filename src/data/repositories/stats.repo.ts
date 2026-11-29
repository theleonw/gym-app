import { unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { kvCache } from '@/data/offline/db';
import type { BodyweightTrendRow, CalendarDay, ExerciseProgressRow, MuscleVolumeRow, PersonalRecord, Streaks, WeeklySummaryRow } from '@/data/types';
import type { ProgressPoint, SessionLite } from '@/domain/progress/progress';
import { requireUserId } from './session';

/** Ejecuta la consulta y guarda el resultado; si falla la red, devuelve la última copia. */
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  try {
    const v = await fn();
    await kvCache.set(key, v);
    return v;
  } catch (err) {
    const stale = await kvCache.getStale<T>(key);
    if (stale) return stale.value;
    throw err;
  }
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export const statsRepo = {
  async weeklySummary(weeks: number, today: string): Promise<WeeklySummaryRow[]> {
    const uid = await requireUserId();
    return cached(`weekly:${uid}:${weeks}`, async () => {
      const rows = unwrap(await getSupabase().rpc('get_weekly_summary', { p_weeks: weeks, p_today: today })) as WeeklySummaryRow[];
      return rows.map((r) => ({ ...r, total_volume_kg: Number(r.total_volume_kg), avg_bodyweight_kg: num(r.avg_bodyweight_kg) }));
    });
  },

  async streaks(today: string): Promise<Streaks> {
    const uid = await requireUserId();
    return cached(`streaks:${uid}`, async () => {
      const rows = unwrap(await getSupabase().rpc('get_streaks', { p_today: today })) as Streaks[];
      return rows[0]!;
    });
  },

  async muscleVolume(fromWeek: string): Promise<MuscleVolumeRow[]> {
    const uid = await requireUserId();
    return cached(`muscle-vol:${uid}:${fromWeek}`, async () => {
      const rows = unwrap(
        await getSupabase().from('v_weekly_muscle_volume').select('*').eq('user_id', uid).gte('week_start', fromWeek).order('week_start'),
      ) as MuscleVolumeRow[];
      return rows.map((r) => ({ ...r, effective_sets: Number(r.effective_sets), weighted_volume_kg: Number(r.weighted_volume_kg) }));
    });
  },

  async exerciseProgress(exerciseId: string): Promise<ExerciseProgressRow[]> {
    const uid = await requireUserId();
    return cached(`ex-progress:${exerciseId}`, async () => {
      const rows = unwrap(
        await getSupabase().from('v_exercise_progress').select('*').eq('user_id', uid).eq('exercise_id', exerciseId).order('local_date').limit(200),
      ) as ExerciseProgressRow[];
      return rows.map((r) => ({ ...r, top_weight_kg: Number(r.top_weight_kg), best_e1rm: num(r.best_e1rm), volume_kg: Number(r.volume_kg) }));
    });
  },

  /** Ejercicios más entrenados (para el selector de la gráfica de progresión). */
  async topExercises(limit = 12): Promise<{ exercise_id: string; sessions: number }[]> {
    const uid = await requireUserId();
    return cached(`top-ex:${uid}`, async () => {
      const rows = unwrap(
        await getSupabase().from('v_exercise_progress').select('exercise_id').eq('user_id', uid).order('local_date', { ascending: false }).limit(500),
      ) as { exercise_id: string }[];
      const counts = new Map<string, number>();
      for (const r of rows) counts.set(r.exercise_id, (counts.get(r.exercise_id) ?? 0) + 1);
      return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([exercise_id, sessions]) => ({ exercise_id, sessions }));
    });
  },

  async calendar(from: string, to: string): Promise<CalendarDay[]> {
    const uid = await requireUserId();
    return cached(`calendar:${uid}:${from}`, async () => {
      const rows = unwrap(
        await getSupabase().from('v_activity_calendar').select('*').eq('user_id', uid).gte('local_date', from).lte('local_date', to),
      ) as CalendarDay[];
      return rows.map((r) => ({ ...r, volume_kg: Number(r.volume_kg), bodyweight_kg: num(r.bodyweight_kg) }));
    });
  },

  async bodyweightTrend(fromDate: string): Promise<BodyweightTrendRow[]> {
    const uid = await requireUserId();
    return cached(`bw-trend:${uid}:${fromDate}`, async () => {
      const rows = unwrap(
        await getSupabase().from('v_bodyweight_trend').select('*').eq('user_id', uid).gte('local_date', fromDate).order('local_date'),
      ) as BodyweightTrendRow[];
      return rows.map((r) => ({ ...r, weight_kg: Number(r.weight_kg), avg_7d: Number(r.avg_7d), delta_vs_prev_7d: num(r.delta_vs_prev_7d) }));
    });
  },

  /** Sesiones completadas (resumen) para comparativas y logros. */
  async sessionsLite(): Promise<(SessionLite & { started_at: string })[]> {
    const uid = await requireUserId();
    return cached(`sessions-lite:${uid}`, async () => {
      const rows = unwrap(
        await getSupabase()
          .from('workout_sessions')
          .select('local_date, started_at, total_volume_kg, working_sets, pr_count, duration_seconds')
          .eq('user_id', uid)
          .eq('status', 'completed')
          .order('local_date')
          .limit(3000),
      ) as Record<string, unknown>[];
      return rows.map((r) => ({
        local_date: String(r.local_date),
        started_at: String(r.started_at),
        total_volume_kg: Number(r.total_volume_kg ?? 0),
        working_sets: Number(r.working_sets ?? 0),
        pr_count: Number(r.pr_count ?? 0),
        duration_seconds: Number(r.duration_seconds ?? 0),
      }));
    });
  },

  /** Mejor 1RM estimado por sesión de varios ejercicios (índice de fuerza). */
  async progressPoints(exerciseIds: string[]): Promise<ProgressPoint[]> {
    const uid = await requireUserId();
    if (exerciseIds.length === 0) return [];
    return cached(`progress-points:${uid}:${exerciseIds.join(',')}`, async () => {
      const rows = unwrap(
        await getSupabase().from('v_exercise_progress').select('exercise_id, local_date, best_e1rm').eq('user_id', uid).in('exercise_id', exerciseIds).order('local_date').limit(3000),
      ) as ProgressPoint[];
      return rows.map((r) => ({ ...r, best_e1rm: num(r.best_e1rm) }));
    });
  },

  async allPRs(): Promise<PersonalRecord[]> {
    const uid = await requireUserId();
    return cached(`prs:${uid}`, async () => {
      const rows = unwrap(
        await getSupabase().from('personal_records').select('*').eq('user_id', uid).order('achieved_at', { ascending: false }).limit(1000),
      ) as PersonalRecord[];
      return rows.map((r) => ({ ...r, value: Number(r.value), weight_kg: num(r.weight_kg), previous_value: num(r.previous_value) }));
    });
  },
};
