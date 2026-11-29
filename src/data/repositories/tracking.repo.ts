import { unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { enqueue } from '@/data/offline/outbox';
import type { BodyMeasurement, BodyWeightLog, CardioSession, DailySteps } from '@/data/types';
import { uuid } from '@/shared/lib/format';
import { requireUserId } from './session';

export const trackingRepo = {
  // ------------------------------------------------------------ pasos (offline-first)
  async setSteps(localDate: string, steps: number, goal: number | null): Promise<void> {
    const uid = await requireUserId();
    const payload: Record<string, unknown> = { user_id: uid, local_date: localDate, steps, source: 'manual' };
    if (goal !== null) payload.goal_steps = goal;
    await enqueue({ op: 'upsert', table: 'daily_steps', pk: localDate, onConflict: 'user_id,local_date', userId: uid, payload });
  },

  async listSteps(from: string, to: string): Promise<DailySteps[]> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('daily_steps').select('*').eq('user_id', uid).gte('local_date', from).lte('local_date', to).order('local_date'),
    ) as DailySteps[];
  },

  // ------------------------------------------------------------ cardio (offline-first)
  async saveCardio(c: Omit<CardioSession, 'id' | 'client_updated_at'> & { id?: string }): Promise<string> {
    const uid = await requireUserId();
    const id = c.id ?? uuid();
    await enqueue({
      op: 'upsert',
      table: 'cardio_sessions',
      pk: id,
      userId: uid,
      payload: { ...c, id, user_id: uid, client_updated_at: new Date().toISOString() },
    });
    return id;
  },

  async deleteCardio(id: string): Promise<void> {
    const uid = await requireUserId();
    await enqueue({ op: 'delete', table: 'cardio_sessions', pk: id, userId: uid, payload: { id } });
  },

  async listCardio(limit = 50): Promise<CardioSession[]> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('cardio_sessions').select('*').eq('user_id', uid).order('started_at', { ascending: false }).limit(limit),
    ) as CardioSession[];
  },

  // ------------------------------------------------------------ peso corporal (offline-first)
  async addWeight(w: Omit<BodyWeightLog, 'id'>): Promise<string> {
    const uid = await requireUserId();
    const id = uuid();
    await enqueue({ op: 'upsert', table: 'body_weight_logs', pk: id, userId: uid, payload: { ...w, id, user_id: uid } });
    return id;
  },

  async deleteWeight(id: string): Promise<void> {
    const uid = await requireUserId();
    await enqueue({ op: 'delete', table: 'body_weight_logs', pk: id, userId: uid, payload: { id } });
  },

  async listWeights(fromDate: string): Promise<BodyWeightLog[]> {
    const uid = await requireUserId();
    const rows = unwrap(
      await getSupabase().from('body_weight_logs').select('*').eq('user_id', uid).gte('local_date', fromDate).order('measured_at', { ascending: false }),
    ) as BodyWeightLog[];
    return rows.map((r) => ({ ...r, weight_kg: Number(r.weight_kg) }));
  },

  async latestWeight(): Promise<number | null> {
    const uid = await requireUserId();
    const { data } = await getSupabase()
      .from('body_weight_logs')
      .select('weight_kg')
      .eq('user_id', uid)
      .order('measured_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? Number(data.weight_kg) : null;
  },

  // ------------------------------------------------------------ medidas
  async saveMeasurement(m: Omit<BodyMeasurement, 'id'>): Promise<void> {
    const uid = await requireUserId();
    unwrap(await getSupabase().from('body_measurements').upsert({ ...m, user_id: uid }, { onConflict: 'user_id,local_date' }));
  },

  async listMeasurements(): Promise<BodyMeasurement[]> {
    const uid = await requireUserId();
    return unwrap(
      await getSupabase().from('body_measurements').select('*').eq('user_id', uid).order('local_date', { ascending: false }).limit(60),
    ) as BodyMeasurement[];
  },

  async deleteMeasurement(id: string): Promise<void> {
    unwrap(await getSupabase().from('body_measurements').delete().eq('id', id));
  },
};
