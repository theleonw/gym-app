import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.theleonw.gymrecomp',
  appName: 'Gym Recomp',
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
      launchShowDuration: 800,
      launchAutoHide: true,
      backgroundColor: '#0a0a0b',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0a0a0b',
      overlaysWebView: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_timer',
      iconColor: '#a3e635',
    },
  },
};

export default config;
