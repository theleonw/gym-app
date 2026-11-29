import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './platform';

export const REST_TIMER_CHANNEL_ID = 'rest-timer';
const REST_TIMER_NOTIFICATION_ID = 1001;

/** Crea el canal de Android para el aviso de fin de descanso (sonido + vibración, prioridad alta). */
export async function setupNotificationChannels(): Promise<void> {
  if (!isNative()) return;
  await LocalNotifications.createChannel({
    id: REST_TIMER_CHANNEL_ID,
    name: 'Temporizador de descanso',
    description: 'Avisa cuando termina el descanso entre series',
    importance: 5,
    visibility: 1,
    vibration: true,
    sound: 'rest_done.wav',
    lights: true,
    lightColor: '#a3e635',
  });
}

export type PermissionState = 'granted' | 'denied' | 'prompt';

export async function ensureNotificationPermission(): Promise<PermissionState> {
  if (!isNative()) {
    if (!('Notification' in globalThis)) return 'denied';
    if (Notification.permission === 'default') return (await Notification.requestPermission()) === 'granted' ? 'granted' : 'denied';
    return Notification.permission === 'granted' ? 'granted' : 'denied';
  }
  const current = await LocalNotifications.checkPermissions();
  if (current.display === 'granted') return 'granted';
  if (current.display === 'denied') return 'denied';
  const requested = await LocalNotifications.requestPermissions();
  return requested.display === 'granted' ? 'granted' : 'denied';
}

/**
 * Programa el aviso de fin de descanso. Se dispara aunque la app esté en segundo plano
 * o con la pantalla apagada (alarma exacta). Reprogramar reemplaza la anterior.
 */
export async function scheduleRestFinished(endsAt: Date, exerciseName: string): Promise<void> {
  if (!isNative()) return;
  await cancelRestFinished();
  await LocalNotifications.schedule({
    notifications: [
      {
        id: REST_TIMER_NOTIFICATION_ID,
        title: '¡Descanso terminado!',
        body: `Siguiente serie: ${exerciseName}`,
        channelId: REST_TIMER_CHANNEL_ID,
        schedule: { at: endsAt, allowWhileIdle: true },
        autoCancel: true,
      },
    ],
  });
}

export async function cancelRestFinished(): Promise<void> {
  if (!isNative()) return;
  await LocalNotifications.cancel({ notifications: [{ id: REST_TIMER_NOTIFICATION_ID }] }).catch(() => undefined);
}
