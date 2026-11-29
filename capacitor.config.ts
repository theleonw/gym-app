import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.theleonw.gymrecomp',
  appName: 'IronPath',
  webDir: 'dist',
  android: {
    // Permite depurar el WebView desde chrome://inspect solo en builds debug.
    webContentsDebuggingEnabled: process.env.CAP_ANDROID_DEBUG === 'true',
    allowMixedContent: false,
  },
  server: {
    androidScheme: 'https',
    // Live reload en el teléfono: CAP_SERVER_URL=http://192.168.x.x:5173 npx cap run android
    ...(process.env.CAP_SERVER_URL ? { url: process.env.CAP_SERVER_URL, cleartext: true } : {}),
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 400,
      launchAutoHide: true,
      backgroundColor: '#08080b',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#08080b',
      overlaysWebView: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_timer',
      iconColor: '#ff6a2b',
    },
  },
};

export default config;
