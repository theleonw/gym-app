import { Preferences } from '@capacitor/preferences';
import { isNative } from './platform';

/**
 * Almacenamiento clave/valor persistente.
 * En Android usa SharedPreferences (sobrevive a que el sistema limpie el WebView),
 * en web usa localStorage. Implementa la interfaz que espera supabase-js para la sesión.
 */
export const persistentStorage = {
  async getItem(key: string): Promise<string | null> {
    if (isNative()) {
      const { value } = await Preferences.get({ key });
      return value;
    }
    return globalThis.localStorage?.getItem(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    if (isNative()) {
      await Preferences.set({ key, value });
      return;
    }
    globalThis.localStorage?.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (isNative()) {
      await Preferences.remove({ key });
      return;
    }
    globalThis.localStorage?.removeItem(key);
  },
};
