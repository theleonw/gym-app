import { App } from '@capacitor/app';
import { onConnectivityChange } from '@/native/network';
import { isNative } from '@/native/platform';
import { flushOutbox, initOutbox } from './outbox';

let started = false;

/** Arranca la sincronización: al iniciar, al volver la red, al volver a primer plano y cada 60 s. */
export function startSyncEngine(): () => void {
  if (started) return () => undefined;
  started = true;
  void initOutbox();

  const offNet = onConnectivityChange((online) => {
    if (online) void flushOutbox();
  });
  const interval = setInterval(() => void flushOutbox(), 60_000);

  let removeResume: (() => void) | null = null;
  if (isNative()) {
    void App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void flushOutbox();
    }).then((h) => {
      removeResume = () => void h.remove();
    });
  } else {
    const onVis = () => document.visibilityState === 'visible' && void flushOutbox();
    document.addEventListener('visibilitychange', onVis);
    removeResume = () => document.removeEventListener('visibilitychange', onVis);
  }

  return () => {
    started = false;
    offNet();
    clearInterval(interval);
    removeResume?.();
  };
}
