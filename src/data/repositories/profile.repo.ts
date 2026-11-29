import { unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { kvCache } from '@/data/offline/db';
import type { Injury, Profile, TrainingProfile, UserSettings } from '@/data/types';
import { requireUserId } from './session';

export interface ProfileBundle {
  profile: Profile;
  training: TrainingProfile;
  settings: UserSettings;
  equipment: string[];
  injuries: Injury[];
}

const CACHE_KEY = 'profile-bundle';

export const profileRepo = {
  /** Perfil completo. Si no hay red, devuelve la última copia local. */
  async getBundle(): Promise<ProfileBundle> {
    const uid = await requireUserId();
    const sb = getSupabase();
    try {
      const [profile, training, settings, equipment, injuries] = await Promise.all([
        sb.from('profiles').select('*').eq('id', uid).single(),
        sb.from('training_profiles').select('*').eq('user_id', uid).single(),
        sb.from('user_settings').select('*').eq('user_id', uid).single(),
        sb.from('user_equipment').select('equipment_key').eq('user_id', uid),
        sb.from('user_injuries').select('*').eq('user_id', uid).order('created_at'),
      ]);
      const bundle: ProfileBundle = {
        profile: unwrap(profile) as Profile,
        training: unwrap(training) as TrainingProfile,
        settings: unwrap(settings) as UserSettings,
        equipment: (unwrap(equipment) as { equipment_key: string }[]).map((r) => r.equipment_key),
        injuries: unwrap(injuries) as Injury[],
      };
      await kvCache.set(`${CACHE_KEY}:${uid}`, bundle);
      return bundle;
    } catch (err) {
      const cached = await kvCache.get<ProfileBundle>(`${CACHE_KEY}:${uid}`);
      if (cached) return cached;
      throw err;
    }
  },

  async updateProfile(patch: Partial<Omit<Profile, 'id'>>): Promise<void> {
    const uid = await requireUserId();
    unwrap(await getSupabase().from('profiles').update(patch).eq('id', uid));
  },

  async updateTraining(patch: Partial<Omit<TrainingProfile, 'user_id'>>): Promise<void> {
    const uid = await requireUserId();
    unwrap(await getSupabase().from('training_profiles').update(patch).eq('user_id', uid));
  },

  async updateSettings(patch: Partial<Omit<UserSettings, 'user_id'>>): Promise<void> {
    const uid = await requireUserId();
    unwrap(await getSupabase().from('user_settings').update(patch).eq('user_id', uid));
  },

  /** Reemplaza el equipamiento disponible por la lista dada. */
  async setEquipment(keys: string[]): Promise<void> {
    const uid = await requireUserId();
    const sb = getSupabase();
    const current = (unwrap(await sb.from('user_equipment').select('equipment_key').eq('user_id', uid)) as { equipment_key: string }[]).map(
      (r) => r.equipment_key,
    );
    const toAdd = keys.filter((k) => !current.includes(k));
    const toRemove = current.filter((k) => !keys.includes(k));
    if (toRemove.length) unwrap(await sb.from('user_equipment').delete().eq('user_id', uid).in('equipment_key', toRemove));
    if (toAdd.length) unwrap(await sb.from('user_equipment').insert(toAdd.map((equipment_key) => ({ user_id: uid, equipment_key }))));
  },

  async saveInjury(injury: Omit<Injury, 'id'> & { id?: string }): Promise<void> {
    const uid = await requireUserId();
    const sb = getSupabase();
    if (injury.id) {
      const { id, ...rest } = injury;
      unwrap(await sb.from('user_injuries').update(rest).eq('id', id));
    } else {
      unwrap(await sb.from('user_injuries').insert({ ...injury, user_id: uid }));
    }
  },

  async deleteInjury(id: string): Promise<void> {
    unwrap(await getSupabase().from('user_injuries').delete().eq('id', id));
  },

  async completeOnboarding(): Promise<void> {
    await profileRepo.updateProfile({ onboarding_completed_at: new Date().toISOString() });
  },
};
