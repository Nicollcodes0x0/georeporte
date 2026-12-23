import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Configuración de Capacitor (puente entre la app web y Android/iOS).
 * - webDir: carpeta que genera "ionic build" / "ng build" y que "npx cap sync" copia al proyecto nativo.
 * - androidScheme https: la app se sirve desde https://localhost dentro del WebView (contexto seguro).
 */
const config: CapacitorConfig = {
  appId: 'cl.ipss.georeporte',
  appName: 'GeoReporte',
  webDir: 'www',
  loggingBehavior: 'debug',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
