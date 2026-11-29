import { Network } from '@capacitor/network';
import { isNative } from './platform';

export async function isOnline(): Promise<boolean> {
  if (isNative()) {
    const status = await Network.getStatus();
    return status.connected;
  }
  return globalThis.navigator?.onLine ?? true;
}

/** Suscripción a cambios de conectividad. Devuelve la función para cancelar. */
export function onConnectivityChange(cb: (online: boolean) => void): () => void {
  if (isNative()) {
    const handle = Network.addListener('networkStatusChange', (s) => cb(s.connected));
    return () => {
      void handle.then((h) => h.remove());
    };
  }
  const on = () => cb(true);
  const off = () => cb(false);
  globalThis.addEventListener('online', on);
  globalThis.addEventListener('offline', off);
  return () => {
    globalThis.removeEventListener('online', on);
    globalThis.removeEventListener('offline', off);
  };
}
