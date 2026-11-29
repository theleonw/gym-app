import { KeepAwake } from '@capacitor-community/keep-awake';
import { isNative } from './platform';

let webLock: WakeLockSentinel | null = null;

/** Mantiene la pantalla encendida durante el entreno activo. */
export async function keepScreenOn(): Promise<void> {
  if (isNative()) {
    await KeepAwake.keepAwake().catch(() => undefined);
    return;
  }
  if ('wakeLock' in navigator) {
    webLock = await navigator.wakeLock.request('screen').catch(() => null);
  }
}

export async function allowScreenOff(): Promise<void> {
  if (isNative()) {
    await KeepAwake.allowSleep().catch(() => undefined);
    return;
  }
  await webLock?.release().catch(() => undefined);
  webLock = null;
}
