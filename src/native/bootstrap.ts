import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { setupNotificationChannels } from './notifications';
import { isNative } from './platform';

type BackHandler = () => boolean;
const backHandlers: BackHandler[] = [];

/**
 * Registra un manejador del botón "atrás" de Android. El último registrado se ejecuta primero
 * (p.ej. cerrar un bottom sheet). Si devuelve true, el evento se consume.
 * Devuelve una función para desregistrarlo.
 */
export function onAndroidBack(handler: BackHandler): () => void {
  backHandlers.push(handler);
  return () => {
    const i = backHandlers.lastIndexOf(handler);
    if (i >= 0) backHandlers.splice(i, 1);
  };
}

/** Inicialización nativa. Se llama una vez antes de montar React. Nunca bloquea el arranque. */
export async function bootstrapNative(): Promise<void> {
  if (!isNative()) return;

  await Promise.allSettled([
    StatusBar.setStyle({ style: Style.Dark }),
    StatusBar.setBackgroundColor({ color: '#0a0a0b' }),
    setupNotificationChannels(),
  ]);

  await App.addListener('backButton', ({ canGoBack }) => {
    for (let i = backHandlers.length - 1; i >= 0; i--) {
      if (backHandlers[i]?.()) return;
    }
    if (canGoBack) {
      globalThis.history.back();
    } else {
      void App.minimizeApp();
    }
  });

  await SplashScreen.hide().catch(() => undefined);
}
