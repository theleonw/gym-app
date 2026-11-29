import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNative } from './platform';

/** Vibraciones del workout player. Nunca lanzan: si el dispositivo no soporta, no pasa nada. */
export const haptics = {
  async tap(): Promise<void> {
    if (!isNative()) return;
    await Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
  },
  async setCompleted(): Promise<void> {
    if (!isNative()) return;
    await Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined);
  },
  async restFinished(): Promise<void> {
    if (isNative()) {
      await Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
      await Haptics.vibrate({ duration: 600 }).catch(() => undefined);
      return;
    }
    globalThis.navigator?.vibrate?.([300, 150, 300]);
  },
  async personalRecord(): Promise<void> {
    if (!isNative()) return;
    await Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
  },
};
