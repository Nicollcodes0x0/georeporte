/**
 * Funciones de ayuda para manejar GeoReporte en el emulador con Appium.
 * La interfaz vive en un WebView (contexto WEBVIEW) y los diálogos de permisos y la cámara
 * son del sistema Android (contexto NATIVE_APP): estas funciones cambian de contexto de forma segura.
 */
const { execFileSync } = require('node:child_process');
const { appendFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { remote } = require('webdriverio');
const { CONTEXTO_WEB, DISPOSITIVO, PAQUETE, PUERTO_APPIUM } = require('./configuracion.cjs');

const CARPETA = join(__dirname, '..', 'reportes');
const CAPTURAS = join(CARPETA, 'capturas');
mkdirSync(CAPTURAS, { recursive: true });

const pausa = ms => new Promise(r => setTimeout(r, ms));

/** Ejecuta un comando de adb en el computador (por ejemplo, para cambiar el GPS o cortar la red). */
function adb(...argumentos) {
  try {
    return execFileSync('adb', ['-s', DISPOSITIVO, ...argumentos], { encoding: 'utf8', timeout: 30_000 });
  } catch (error) {
    console.warn(`adb ${argumentos.join(' ')} falló: ${error.message}`);
    return '';
  }
}

/** GPS simulado del emulador ("adb emu geo fix" recibe primero la longitud y luego la latitud). */
function fijarGps({ latitude, longitude }) {
  adb('emu', 'geo', 'fix', String(longitude), String(latitude));
}

function red(activa) {
  adb('shell', 'svc', 'wifi', activa ? 'enable' : 'disable');
  adb('shell', 'svc', 'data', activa ? 'enable' : 'disable');
}

/** Abre la app ya instalada (la instala el script de CI) sin borrar sus datos. */
async function abrirApp() {
  const driver = await remote({
    hostname: '127.0.0.1',
    port: PUERTO_APPIUM,
    path: '/',
    logLevel: 'error',
    // Varios elementos pueden coincidir (por ejemplo, las tarjetas de la lista): se usa el primero.
    strictSelectors: false,
    connectionRetryTimeout: 240_000,
    capabilities: {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      'appium:udid': DISPOSITIVO,
      'appium:appPackage': PAQUETE,
      'appium:appActivity': '.MainActivity',
      'appium:noReset': true,
      'appium:autoGrantPermissions': false,
      'appium:chromedriverAutodownload': true,
      'appium:ensureWebviewsHavePages': true,
      'appium:nativeWebScreenshot': true,
      'appium:newCommandTimeout': 300,
      'appium:adbExecTimeout': 60_000,
      'appium:uiautomator2ServerInstallTimeout': 120_000,
    },
  });
  await irAWeb(driver);
  await driver.$('ion-app').waitForExist({ timeout: 40_000 });
  return driver;
}

async function irAWeb(driver, espera = 40_000) {
  await driver.waitUntil(
    async () => (await driver.getContexts()).some(c => (typeof c === 'string' ? c : c.id) === CONTEXTO_WEB),
    { timeout: espera, timeoutMsg: 'El WebView de la app no apareció' },
  );
  await driver.switchContext(CONTEXTO_WEB);
}

async function irANativo(driver) {
  await driver.switchContext('NATIVE_APP');
}

/** Cierra el aviso "La app no responde" que a veces aparece en emuladores lentos. */
async function cerrarDialogosSistema(driver) {
  const boton = await driver.$('//*[@resource-id="android:id/aerr_wait"]');
  if (await boton.isExisting().catch(() => false)) await boton.click().catch(() => undefined);
}

async function esperar(driver, selector, timeout = 20_000) {
  const elemento = await driver.$(selector);
  await elemento.waitForExist({ timeout });
  await driver.execute(el => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), elemento).catch(() => undefined);
  await pausa(400);
  await elemento.waitForDisplayed({ timeout: 10_000 });
  return elemento;
}

async function tocar(driver, selector, timeout) {
  const elemento = await esperar(driver, selector, timeout);
  await elemento.click();
}

async function escribir(driver, selector, texto) {
  const elemento = await esperar(driver, selector);
  await elemento.click();
  await elemento.setValue(texto);
}

/** Toca un elemento por su texto visible (botones de action sheet, alertas o menú). */
async function tocarTexto(driver, selector, texto, timeout = 15_000) {
  await driver.waitUntil(
    () =>
      driver.execute(
        (sel, t) => {
          const el = [...document.querySelectorAll(sel)].find(e => e.textContent.trim().includes(t));
          el?.click();
          return !!el;
        },
        selector,
        texto,
      ),
    { timeout, timeoutMsg: `No apareció "${texto}" en ${selector}` },
  );
}

/** Abre el menú lateral (equivale a tocar el botón ☰ de la página visible). */
async function abrirMenu(driver) {
  await driver.execute(() => document.querySelector('ion-menu')?.open());
  await pausa(900);
}

async function esperarUrl(driver, fragmento, timeout = 20_000) {
  await driver.waitUntil(async () => (await driver.getUrl()).includes(fragmento), {
    timeout,
    timeoutMsg: `La app no llegó a ${fragmento}`,
  });
}

/** Responde el diálogo nativo de permisos de Android. Devuelve false si no apareció. */
async function responderPermiso(driver, nombreCaptura, timeout = 20_000) {
  await irANativo(driver);
  const xpath =
    '//*[contains(@resource-id,"permission_allow_foreground_only_button") or contains(@resource-id,"permission_allow_button")]';
  let aparecio = false;
  const limite = Date.now() + timeout;
  while (Date.now() < limite) {
    await cerrarDialogosSistema(driver);
    const boton = await driver.$(xpath);
    if (await boton.isDisplayed().catch(() => false)) {
      await pausa(1200);
      if (nombreCaptura) await capturar(driver, nombreCaptura);
      await boton.click();
      aparecio = true;
      break;
    }
    await pausa(600);
  }
  await irAWeb(driver);
  return aparecio;
}

async function capturar(driver, nombre) {
  await driver.saveScreenshot(join(CAPTURAS, `${nombre}.png`)).catch(error => console.warn(`Captura ${nombre}: ${error.message}`));
}

/**
 * Marca el inicio de un paso de la demo (se usa para los subtítulos del video).
 * Cada línea de pasos.jsonl tiene la hora y el texto que se mostrará en pantalla.
 */
function paso(texto) {
  console.log(`[demo] ${texto}`);
  appendFileSync(join(CARPETA, 'pasos.jsonl'), JSON.stringify({ t: Date.now(), texto }) + '\n');
}

module.exports = {
  abrirApp, abrirMenu, adb, capturar, cerrarDialogosSistema, escribir, esperar, esperarUrl, fijarGps, irANativo, irAWeb, pausa,
  paso, red, responderPermiso, tocar, tocarTexto,
};
