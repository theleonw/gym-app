import { AppError, toAppError, unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { db, kvCache } from '@/data/offline/db';
import { drainOutbox, enqueue } from '@/data/offline/outbox';
import type {
  ExerciseBests,
  LastPerformanceRow,
  PersonalRecord,
  SessionSummary,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/data/types';
import type { ActiveWorkout } from '@/features/workout/model';
import { requireUserId } from './session';

const now = () => new Date().toISOString();

export interface SessionDetail extends WorkoutSession {
  exercises: (WorkoutExercise & { sets: WorkoutSet[] })[];
}

export const workoutsRepo = {
  // ---------------------------------------------------------------- borrador local
  async loadActive(): Promise<ActiveWorkout | null> {
    const uid = await requireUserId();
    const row = await db.activeWorkout.get('current');
    if (!row || row.userId !== uid) return null;
    return row.workout;
  },

  async persistActive(workout: ActiveWorkout): Promise<void> {
    const uid = await requireUserId();
    await db.activeWorkout.put({ key: 'current', userId: uid, workout, updatedAt: Date.now() });
  },

  async clearActive(): Promise<void> {
    await db.activeWorkout.delete('current');
  },

  /** Respaldo del borrador en el servidor (se fusiona en la cola: como máximo un envío pendiente). */
  async backupDraft(workout: ActiveWorkout): Promise<void> {
    const uid = await requireUserId();
    await enqueue({
      op: 'upsert',
      table: 'workout_drafts',
      pk: uid,
      onConflict: 'user_id',
      userId: uid,
      payload: {
        user_id: uid,
        session_id: workout.session.id,
        payload: workout as unknown as Record<string, unknown>,
        schema_version: workout.schemaVersion,
        client_updated_at: now(),
      },
    });
  },

  /** Recupera un borrador del servidor (p.ej. tras reinstalar la app). */
  async fetchServerDraft(): Promise<ActiveWorkout | null> {
    const uid = await requireUserId();
    const { data, error } = await getSupabase().from('workout_drafts').select('payload, session_id').eq('user_id', uid).maybeSingle();
    if (error || !data) return null;
    const { data: s } = await getSupabase().from('workout_sessions').select('status').eq('id', data.session_id).maybeSingle();
    if (s && s.status !== 'in_progress') return null;
    return data.payload as ActiveWorkout;
  },

  // ---------------------------------------------------------------- sincronización (outbox)
  async syncSession(s: WorkoutSession): Promise<void> {
    const uid = await requireUserId();
    const { user_id: _ignored, ...rest } = s;
    await enqueue({ op: 'upsert', table: 'workout_sessions', pk: s.id, userId: uid, payload: { ...rest, user_id: uid, client_updated_at: now() } });
  },

  async syncExercise(we: WorkoutExercise): Promise<void> {
    const uid = await requireUserId();
    await enqueue({ op: 'upsert', table: 'workout_exercises', pk: we.id, userId: uid, payload: { ...we, client_updated_at: now() } });
  },

  async deleteExercise(id: string): Promise<void> {
    const uid = await requireUserId();
    await enqueue({ op: 'delete', table: 'workout_exercises', pk: id, userId: uid, payload: { id } });
  },

  async syncSet(set: WorkoutSet): Promise<void> {
    const uid = await requireUserId();
    const { session_id: _s, exercise_id: _e, ...rest } = set;
    await enqueue({ op: 'upsert', table: 'workout_sets', pk: set.id, userId: uid, payload: { ...rest, client_updated_at: now() } });
  },

  async deleteSet(id: string): Promise<void> {
    const uid = await requireUserId();
    await enqueue({ op: 'delete', table: 'workout_sets', pk: id, userId: uid, payload: { id } });
  },

  /**
   * Cierra el entreno. Primero vacía la cola para que el servidor tenga todas las series.
   * Si no hay red, deja el cierre encolado y devuelve null (el resumen se calcula localmente).
   */
  async finalize(sessionId: string, endedAt: string): Promise<SessionSummary | null> {
    const uid = await requireUserId();
    const drained = await drainOutbox(20_000);
    if (drained) {
      try {
        return unwrap(await getSupabase().rpc('finalize_workout_session', { p_session_id: sessionId, p_ended_at: endedAt })) as SessionSummary;
      } catch (err) {
        const e = toAppError(err);
        if (!e.retryable) throw e;
      }
    }
    await enqueue({ op: 'rpc', table: 'finalize_workout_session', pk: sessionId, userId: uid, payload: { p_session_id: sessionId, p_ended_at: endedAt } });
    return null;
  },

  async abandon(session: WorkoutSession): Promise<void> {
    const uid = await requireUserId();
    await enqueue({
      op: 'upsert',
      table: 'workout_sessions',
      pk: session.id,
      userId: uid,
      payload: { id: session.id, user_id: uid, name: session.name, local_date: session.local_date, started_at: session.started_at, status: 'abandoned', ended_at: now(), client_updated_at: now() },
    });
    await enqueue({ op: 'delete', table: 'workout_drafts', pk: uid, userId: uid, payload: { user_id: uid } });
  },

  // ---------------------------------------------------------------- lecturas
  /** Última sesión de cada ejercicio para sobrecarga progresiva (con caché offline por ejercicio). */
  async lastPerformance(exerciseIds: string[], excludeSession: string | null): Promise<Map<string, LastPerformanceRow[]>> {
    const map = new Map<string, LastPerformanceRow[]>();
    if (!exerciseIds.length) return map;
    try {
      const rows = unwrap(
        await getSupabase().rpc('get_last_performance', { p_exercise_ids: exerciseIds, p_exclude_session: excludeSession }),
      ) as LastPerformanceRow[];
      for (const id of exerciseIds) map.set(id, []);
      for (const r of rows) map.get(r.exercise_id)?.push({ ...r, weight_kg: Number(r.weight_kg), rir: r.rir === null ? null : Number(r.rir) });
      await Promise.all([...map.entries()].map(([id, v]) => kvCache.set(`last-perf:${id}`, v)));
    } catch {
      for (const id of exerciseIds) map.set(id, (await kvCache.get<LastPerformanceRow[]>(`last-perf:${id}`)) ?? []);
    }
    return map;
  },

  async bests(exerciseIds: string[]): Promise<Map<string, ExerciseBests>> {
    const map = new Map<string, ExerciseBests>();
    if (!exerciseIds.length) return map;
    try {
      const rows = unwrap(await getSupabase().rpc('get_exercise_bests', { p_exercise_ids: exerciseIds })) as ExerciseBests[];
      for (const r of rows) {
        const v = {
          ...r,
          best_weight_kg: r.best_weight_kg === null ? null : Number(r.best_weight_kg),
          best_e1rm: r.best_e1rm === null ? null : Number(r.best_e1rm),
          best_set_volume: r.best_set_volume === null ? null : Number(r.best_set_volume),
        };
        map.set(r.exercise_id, v);
        await kvCache.set(`bests:${r.exercise_id}`, v);
      }
    } catch {
      for (const id of exerciseIds) {
        const v = await kvCache.get<ExerciseBests>(`bests:${id}`);
        if (v) map.set(id, v);
      }
    }
    return map;
  },

  async history(limit = 30, before?: string): Promise<WorkoutSession[]> {
    const uid = await requireUserId();
    let q = getSupabase().from('workout_sessions').select('*').eq('user_id', uid).eq('status', 'completed').order('started_at', { ascending: false }).limit(limit);
    if (before) q = q.lt('started_at', before);
    return unwrap(await q) as WorkoutSession[];
  },

  async lastCompletedDayId(): Promise<string | null> {
    const uid = await requireUserId();
    try {
      const { data } = await getSupabase()
        .from('workout_sessions')
        .select('routine_day_id')
        .eq('user_id', uid)
        .eq('status', 'completed')
        .not('routine_day_id', 'is', null)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const id = (data?.routine_day_id as string | undefined) ?? null;
      await kvCache.set(`last-day:${uid}`, id);
      return id;
    } catch {
      return (await kvCache.get<string | null>(`last-day:${uid}`)) ?? null;
    }
  },

  async detail(id: string): Promise<SessionDetail> {
    const s = unwrap(
      await getSupabase().from('workout_sessions').select('*, exercises:workout_exercises(*, sets:workout_sets(*))').eq('id', id).single(),
    ) as SessionDetail;
    return {
      ...s,
      exercises: [...s.exercises]
        .sort((a, b) => a.position - b.position)
        .map((e) => ({ ...e, sets: [...e.sets].sort((a, b) => a.set_index - b.set_index).map((x) => ({ ...x, weight_kg: Number(x.weight_kg) })) })),
    };
  },

  async summary(id: string): Promise<SessionSummary> {
    // finalize es idempotente: en una sesión ya cerrada solo devuelve el resumen.
    return unwrap(await getSupabase().rpc('finalize_workout_session', { p_session_id: id, p_ended_at: null })) as SessionSummary;
  },

  async deleteSession(id: string): Promise<void> {
    unwrap(await getSupabase().from('workout_sessions').delete().eq('id', id));
  },

  async recentPRs(limit = 10): Promise<PersonalRecord[]> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('personal_records').select('*').eq('user_id', uid).order('achieved_at', { ascending: false }).limit(limit),
    ) as PersonalRecord[];
  },

  async exercisePRs(exerciseId: string): Promise<PersonalRecord[]> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('personal_records').select('*').eq('user_id', uid).eq('exercise_id', exerciseId).order('achieved_at', { ascending: false }).limit(50),
    ) as PersonalRecord[];
  },
};

export function assertNoActive(active: ActiveWorkout | null): void {
  if (active) throw new AppError('conflict', 'Ya tienes un entreno en curso. Termínalo o descártalo primero.');
}
