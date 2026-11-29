import type { Session } from '@supabase/supabase-js';
import { toAppError } from '@/core/errors/app-error';
import { getSupabase } from '@/core/supabase/client';
import { clearLocalData } from '@/data/offline/db';
import { resetUserIdCache } from './session';

export const authRepo = {
  async getSession(): Promise<Session | null> {
    const { data } = await getSupabase().auth.getSession();
    return data.session;
  },

  onChange(cb: (session: Session | null) => void): () => void {
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
      resetUserIdCache();
      cb(session);
    });
    return () => data.subscription.unsubscribe();
  },

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw toAppError(error);
  },

  /** Devuelve true si la cuenta quedó activa de inmediato; false si requiere confirmar el correo. */
  async signUp(email: string, password: string, displayName: string): Promise<boolean> {
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: displayName.trim() } },
    });
    if (error) throw toAppError(error);
    return data.session !== null;
  },

  async resetPassword(email: string): Promise<void> {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim());
    if (error) throw toAppError(error);
  },

  async signOut(): Promise<void> {
    await getSupabase().auth.signOut();
    resetUserIdCache();
    await clearLocalData();
  },
};
