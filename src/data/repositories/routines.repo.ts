import { unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { routinePayloadSchema, type RoutinePayloadInput } from '@/domain/routine/routine-schema';
import { kvCache } from '@/data/offline/db';
import type { Routine, RoutineDay, RoutineDayFull, RoutineExercise, RoutineFull } from '@/data/types';
import { requireUserId } from './session';

const FULL_SELECT = '*, days:routine_days(*, exercises:routine_exercises(*))';

function sortFull(r: RoutineFull): RoutineFull {
  return {
    ...r,
    days: [...r.days]
      .sort((a, b) => a.position - b.position)
      .map((d) => ({ ...d, exercises: [...d.exercises].sort((a, b) => a.position - b.position) })),
  };
}

export const routinesRepo = {
  async list(): Promise<Routine[]> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('routines').select('*').eq('user_id', uid).is('archived_at', null).order('is_active', { ascending: false }).order('updated_at', { ascending: false }),
    ) as Routine[];
  },

  async getFull(id: string): Promise<RoutineFull> {
    const r = unwrap(await getSupabase().from('routines').select(FULL_SELECT).eq('id', id).single()) as RoutineFull;
    const full = sortFull(r);
    if (full.is_active) await kvCache.set(`active-routine:${full.user_id}`, full);
    return full;
  },

  /** Rutina activa con caché offline (la pantalla "Hoy" funciona sin red). */
  async getActive(): Promise<RoutineFull | null> {
    const uid = await requireUserId();
    const key = `active-routine:${uid}`;
    try {
      const { data, error } = await getSupabase()
        .from('routines')
        .select(FULL_SELECT)
        .eq('user_id', uid)
        .eq('is_active', true)
        .is('archived_at', null)
        .maybeSingle();
      if (error) throw error;
      const full = data ? sortFull(data as RoutineFull) : null;
      await kvCache.set(key, full);
      return full;
    } catch (err) {
      const cached = await kvCache.getStale<RoutineFull | null>(key);
      if (cached) return cached.value;
      throw err;
    }
  },

  /** Guarda una rutina completa en una sola transacción (RPC save_routine). */
  async save(payload: RoutinePayloadInput): Promise<string> {
    const parsed = routinePayloadSchema.parse(payload);
    return unwrap(await getSupabase().rpc('save_routine', { p_payload: parsed })) as string;
  },

  /** Rutina manual vacía con N días (los ejercicios se agregan en el editor). */
  async createEmpty(name: string, dayNames: string[]): Promise<string> {
    const uid = await requireUserId();
    const sb = getSupabase();
    const r = unwrap(await sb.from('routines').insert({ user_id: uid, name, source: 'manual' }).select('id').single()) as { id: string };
    if (dayNames.length) {
      unwrap(await sb.from('routine_days').insert(dayNames.map((n, i) => ({ routine_id: r.id, user_id: uid, name: n, position: i }))));
    }
    return r.id;
  },

  async update(id: string, patch: Partial<Pick<Routine, 'name' | 'description' | 'is_template'>>): Promise<void> {
    unwrap(await getSupabase().from('routines').update(patch).eq('id', id));
  },

  async activate(id: string): Promise<void> {
    unwrap(await getSupabase().rpc('activate_routine', { p_routine_id: id }));
  },

  async archive(id: string): Promise<void> {
    unwrap(await getSupabase().from('routines').update({ archived_at: new Date().toISOString(), is_active: false }).eq('id', id));
  },

  async duplicate(id: string, name?: string, asTemplate = false): Promise<string> {
    return unwrap(await getSupabase().rpc('duplicate_routine', { p_routine_id: id, p_name: name ?? null, p_as_template: asTemplate })) as string;
  },

  async addDay(routineId: string, name: string, position: number): Promise<RoutineDay> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('routine_days').insert({ routine_id: routineId, user_id: uid, name, position }).select('*').single(),
    ) as RoutineDay;
  },

  async updateDay(id: string, patch: Partial<Pick<RoutineDay, 'name' | 'focus' | 'weekday' | 'estimated_minutes' | 'notes'>>): Promise<void> {
    unwrap(await getSupabase().from('routine_days').update(patch).eq('id', id));
  },

  async deleteDay(day: RoutineDayFull, allDays: RoutineDayFull[]): Promise<void> {
    const sb = getSupabase();
    unwrap(await sb.from('routine_days').delete().eq('id', day.id));
    const remaining = allDays.filter((d) => d.id !== day.id).map((d) => d.id);
    if (remaining.length) unwrap(await sb.rpc('reorder_routine_days', { p_routine_id: day.routine_id, p_ordered_ids: remaining }));
  },

  async duplicateDay(dayId: string): Promise<string> {
    return unwrap(await getSupabase().rpc('duplicate_routine_day', { p_day_id: dayId, p_target_routine_id: null })) as string;
  },

  async reorderDays(routineId: string, orderedIds: string[]): Promise<void> {
    unwrap(await getSupabase().rpc('reorder_routine_days', { p_routine_id: routineId, p_ordered_ids: orderedIds }));
  },

  async addExercise(dayId: string, exerciseId: string, position: number, defaults: Partial<RoutineExercise> = {}): Promise<RoutineExercise> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase()
        .from('routine_exercises')
        .insert({
          routine_day_id: dayId,
          user_id: uid,
          exercise_id: exerciseId,
          position,
          target_sets: defaults.target_sets ?? 3,
          rep_min: defaults.rep_min ?? 8,
          rep_max: defaults.rep_max ?? 12,
          target_rir: defaults.target_rir ?? 2,
          rest_seconds: defaults.rest_seconds ?? 120,
          warmup_sets: defaults.warmup_sets ?? 0,
        })
        .select('*')
        .single(),
    ) as RoutineExercise;
  },

  async updateExercise(id: string, patch: Partial<Omit<RoutineExercise, 'id' | 'routine_day_id' | 'position'>>): Promise<void> {
    unwrap(await getSupabase().from('routine_exercises').update(patch).eq('id', id));
  },

  async deleteExercise(ex: RoutineExercise, dayExercises: RoutineExercise[]): Promise<void> {
    const sb = getSupabase();
    unwrap(await sb.from('routine_exercises').delete().eq('id', ex.id));
    const remaining = dayExercises.filter((e) => e.id !== ex.id).map((e) => e.id);
    if (remaining.length) unwrap(await sb.rpc('reorder_routine_exercises', { p_day_id: ex.routine_day_id, p_ordered_ids: remaining }));
  },

  async reorderExercises(dayId: string, orderedIds: string[]): Promise<void> {
    unwrap(await getSupabase().rpc('reorder_routine_exercises', { p_day_id: dayId, p_ordered_ids: orderedIds }));
  },
};

/** Siguiente día a entrenar: el del día de la semana si está asignado; si no, rota tras el último completado. */
export function pickTodayDay(routine: RoutineFull, weekday: number, lastCompletedDayId: string | null): RoutineDayFull | null {
  if (routine.days.length === 0) return null;
  const byWeekday = routine.days.find((d) => d.weekday === weekday);
  if (byWeekday) return byWeekday;
  if (routine.days.some((d) => d.weekday !== null)) return null; // día de descanso en una rutina con calendario
  const lastIdx = routine.days.findIndex((d) => d.id === lastCompletedDayId);
  return routine.days[(lastIdx + 1) % routine.days.length] ?? routine.days[0] ?? null;
}
