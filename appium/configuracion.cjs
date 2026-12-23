/** Datos comunes de la demo con Appium. */
const { join } = require('node:path');

const PAQUETE = 'cl.ipss.georeporte';

module.exports = {
  PAQUETE,
  PUERTO_APPIUM: Number(process.env.PUERTO_APPIUM ?? 4723),
  RUTA_APK: join(__dirname, '..', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  CONTEXTO_WEB: `WEBVIEW_${PAQUETE}`,
  DISPOSITIVO: process.env.DISPOSITIVO ?? 'emulator-5554',
  /** Ubicación simulada del emulador: Paseo Ahumada, Santiago centro. */
  SANTIAGO: { latitude: -33.43781, longitude: -70.65049 },
};
