import { unwrap } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { kvCache } from '@/data/offline/db';
import type { Entitlement } from '@/data/types';
import { requireUserId } from './session';

export const entitlementsRepo = {
  /** Plan y features del usuario. Sin red usa la última copia (nunca bloquea al usuario offline). */
  async get(): Promise<Entitlement[]> {
    const uid = await requireUserId();
    const key = `entitlements:${uid}`;
    try {
      const rows = unwrap(await getSupabase().rpc('get_my_entitlements')) as Entitlement[];
      await kvCache.set(key, rows);
      return rows;
    } catch (err) {
      const cached = await kvCache.get<Entitlement[]>(key);
      if (cached) return cached;
      throw err;
    }
  },

  async plans(): Promise<{ id: string; name: string; description: string | null; is_premium: boolean; price_cents: number; currency: string; billing_period: string | null }[]> {
    return unwrap(await getSupabase().from('plans').select('*').eq('is_public', true).order('sort_order')) as never;
  },
};
