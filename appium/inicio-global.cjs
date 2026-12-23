/** Antes de la demo: inicia el servidor de Appium con el SDK de Android y Java configurados. */
const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, openSync } = require('node:fs');
const { homedir } = require('node:os');
const { join } = require('node:path');
const { PUERTO_APPIUM } = require('./configuracion.cjs');

function entornoAndroid() {
  const entorno = { ...process.env };
  const sdk = [
    entorno.ANDROID_HOME,
    entorno.ANDROID_SDK_ROOT,
    entorno.LOCALAPPDATA && join(entorno.LOCALAPPDATA, 'Android', 'Sdk'),
    join(homedir(), 'Android', 'Sdk'),
  ].find(ruta => ruta && existsSync(ruta));
  if (!sdk) throw new Error('No se encontró el SDK de Android (ANDROID_HOME).');
  entorno.ANDROID_HOME = sdk;
  entorno.ANDROID_SDK_ROOT = sdk;
  return entorno;
}

async function responde(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

module.exports = async () => {
  const url = `http://127.0.0.1:${PUERTO_APPIUM}/status`;
  if (await responde(url)) return;
  const carpeta = join(__dirname, '..', 'reportes');
  mkdirSync(carpeta, { recursive: true });
  const registro = openSync(join(carpeta, 'appium.log'), 'a');
  // --relaxed-security permite usar adb desde las pruebas (solo en el emulador de pruebas).
  const servidor = spawn('npx', ['appium', '--port', String(PUERTO_APPIUM), '--relaxed-security', '--log-level', 'info'], {
    stdio: ['ignore', registro, registro],
    detached: true,
    env: entornoAndroid(),
  });
  globalThis.__SERVIDOR_APPIUM__ = servidor;
  for (let i = 0; i < 60; i++) {
    if (await responde(url)) return;
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('Appium no inició en 60 segundos. Revisa reportes/appium.log');
};
