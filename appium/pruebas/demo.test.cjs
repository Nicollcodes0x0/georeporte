/**
 * Demostración completa de GeoReporte en el emulador de Android (se graba en video).
 * Recorre: lista desde la API, menú lateral, buscador y filtros, permisos de GPS y cámara,
 * dirección y clima desde APIs externas, creación con foto, detalle y cambio de estado,
 * modo sin conexión con cola y sincronización automática, monitor de red y eliminación.
 *
 * Cada etapa se valida con expect. Si una etapa falla, se registra y la demo continúa,
 * para que el video y las capturas queden completos; al final la prueba informa las fallas.
 */
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const {
  abrirApp, abrirMenu, capturar, cerrarDialogosSistema, escribir, esperar, esperarUrl, fijarGps, irANativo, irAWeb, pausa, paso, red,
  responderPermiso, tocar, tocarTexto,
} = require('../ayudantes.cjs');
const { PAQUETE, SANTIAGO } = require('../configuracion.cjs');

const resultados = [];

async function etapa(nombre, fn) {
  const inicio = Date.now();
  try {
    await fn();
    resultados.push({ nombre, ok: true, ms: Date.now() - inicio });
  } catch (error) {
    console.error(`Etapa "${nombre}" falló: ${error.message}`);
    resultados.push({ nombre, ok: false, ms: Date.now() - inicio, error: error.message.split('\n')[0] });
  }
}

async function contarTarjetas(driver) {
  return driver.execute(() => document.querySelectorAll('app-tarjeta-reporte').length);
}

/** Abre el primer reporte de la lista (el más reciente). */
async function tocarPrimeraTarjeta(driver) {
  await esperar(driver, 'app-tarjeta-reporte ion-card');
  await driver.execute(() => document.querySelector('app-tarjeta-reporte ion-card').click());
}

async function textoDe(driver, selector) {
  return driver.execute(sel => document.querySelector(sel)?.textContent?.trim() ?? '', selector);
}

describe('Demo de GeoReporte en el emulador', () => {
  let driver;

  beforeAll(async () => {
    fijarGps(SANTIAGO);
    driver = await abrirApp();
  });

  afterAll(async () => {
    writeFileSync(join(__dirname, '..', '..', 'reportes', 'demo.json'), JSON.stringify(resultados, null, 2));
    await driver?.deleteSession().catch(() => undefined);
  });

  test('recorrido completo de la app', async () => {
    await etapa('Lista de reportes desde la API REST', async () => {
      paso('GeoReporte abre al instante con la caché y trae los reportes desde la API REST');
      await esperar(driver, 'app-tarjeta-reporte', 45_000);
      await pausa(2500);
      expect(await contarTarjetas(driver)).toBeGreaterThan(0);
      await capturar(driver, '01-lista');
    });

    await etapa('Menú lateral', async () => {
      paso('Menú lateral (ion-menu): estado de conexión, filtros rápidos y sincronización');
      await abrirMenu(driver);
      await pausa(1500);
      await capturar(driver, '02-menu');
      await tocarTexto(driver, 'ion-menu ion-item', 'Prioridad alta');
      await pausa(1800);
      await capturar(driver, '02b-filtro-alta');
      await abrirMenu(driver);
      await pausa(1000);
      await tocarTexto(driver, 'ion-menu ion-item', 'Todos los reportes');
      await pausa(1200);
    });

    await etapa('Buscador con debounce y filtros', async () => {
      paso('Buscador (ion-searchbar) con debounce y filtros por estado y categoría');
      await escribir(driver, 'ion-searchbar[data-prueba="buscador"] input', 'bache');
      await pausa(1800);
      await capturar(driver, '03-busqueda');
      await driver.execute(() => {
        const s = document.querySelector('ion-searchbar[data-prueba="buscador"]');
        s.value = '';
        s.dispatchEvent(new CustomEvent('ionInput', { detail: { value: '' } }));
      });
      await pausa(800);
      await tocar(driver, 'ion-segment-button[value="pendiente"]');
      await pausa(1500);
      await capturar(driver, '03b-filtro-pendientes');
      await tocar(driver, 'ion-segment-button[value="todos"]');
      await pausa(1000);
    });

    await etapa('Permiso de ubicación y GPS', async () => {
      paso('Botón flotante (ion-fab) → Nuevo reporte. Android pide el permiso de ubicación');
      await tocar(driver, 'ion-fab-button[data-prueba="fab-nuevo"]');
      await esperarUrl(driver, '/tabs/nuevo');
      const pidio = await responderPermiso(driver, '04-permiso-ubicacion');
      expect(pidio).toBe(true);
      paso('GPS: coordenadas y precisión; Nominatim entrega la dirección y Open-Meteo el clima');
      await driver.waitUntil(async () => (await textoDe(driver, '[data-prueba="coordenadas"]')).includes('-33'), {
        timeout: 40_000,
        timeoutMsg: 'No llegaron las coordenadas del GPS',
      });
      await driver
        .waitUntil(async () => !!(await textoDe(driver, '[data-prueba="clima"]')), { timeout: 20_000 })
        .catch(() => console.warn('El clima no llegó a tiempo'));
      await esperar(driver, '[data-prueba="bloque-ubicacion"]');
      await pausa(2000);
      await capturar(driver, '05-ubicacion');
      console.log(`Dirección: ${await textoDe(driver, '[data-prueba="direccion"]')}`);
      console.log(`Clima: ${await textoDe(driver, '[data-prueba="clima"]')}`);
    });

    await etapa('Validaciones del formulario', async () => {
      paso('Validaciones reactivas: el formulario avisa campo por campo qué falta');
      await tocar(driver, 'ion-button[data-prueba="guardar"]');
      await pausa(1500);
      await esperar(driver, 'ion-input[data-prueba="campo-titulo"]');
      await pausa(800);
      await capturar(driver, '06-validaciones');
    });

    await etapa('Permiso de cámara y foto', async () => {
      paso('Cámara: Android pide el permiso y se abre la cámara del sistema');
      await tocar(driver, 'ion-button[data-prueba="tomar-foto"]');
      const pidio = await responderPermiso(driver, '07-permiso-camara');
      expect(pidio).toBe(true);
      await irANativo(driver);
      await driver.waitUntil(async () => (await driver.getCurrentPackage()) !== PAQUETE, {
        timeout: 25_000,
        timeoutMsg: 'No se abrió la cámara',
      });
      await pausa(3500);
      await capturar(driver, '07b-camara');
      await cerrarDialogosSistema(driver);
      const disparador = await driver.$('//*[contains(@resource-id,"shutter_button") or contains(@content-desc,"Shutter")]');
      if (await disparador.waitForDisplayed({ timeout: 8000 }).then(() => true, () => false)) await disparador.click();
      else await driver.pressKeyCode(27).catch(() => undefined);
      const confirmar = await driver.$(
        '//*[contains(@resource-id,"done_button") or contains(@resource-id,"btn_done") or contains(@content-desc,"Done")]',
      );
      await confirmar.waitForDisplayed({ timeout: 12_000 });
      await pausa(1200);
      await confirmar.click();
      await driver.waitUntil(async () => (await driver.getCurrentPackage()) === PAQUETE, { timeout: 25_000 });
      await irAWeb(driver);
      paso('La foto se comprime (1024 px y miniatura de 240 px) y se muestra la vista previa');
      const foto = await esperar(driver, 'img[data-prueba="vista-previa"]', 20_000);
      expect(await foto.getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
      await pausa(2000);
      await capturar(driver, '08-foto');
    });

    await etapa('Crear reporte', async () => {
      paso('Se completan título, categoría (ion-select), prioridad y descripción');
      await escribir(driver, 'ion-input[data-prueba="campo-titulo"] input', 'Bache en cruce peatonal de Paseo Ahumada');
      await tocar(driver, 'ion-select[data-prueba="campo-categoria"]');
      await pausa(1200);
      await tocarTexto(driver, '.action-sheet-button', 'Bache en calzada');
      await pausa(800);
      await escribir(
        driver,
        'ion-textarea[data-prueba="campo-descripcion"] textarea',
        'Hoyo de unos 30 cm justo en el paso de cebra. Los peatones tropiezan y los autos frenan de golpe.',
      );
      await pausa(1000);
      await capturar(driver, '09-formulario');
      paso('Enviar: POST a la API, aviso (ion-toast) y vibración (haptics); el formulario se limpia solo');
      await tocar(driver, 'ion-button[data-prueba="guardar"]');
      await esperarUrl(driver, '/tabs/reportes', 20_000);
      await pausa(1500);
      await capturar(driver, '10-creado');
      await driver.waitUntil(
        () => driver.execute(() => !document.querySelector('app-tarjeta-reporte .icono-sync')),
        { timeout: 20_000, timeoutMsg: 'El reporte no se sincronizó' },
      );
      expect(await textoDe(driver, 'app-tarjeta-reporte h2')).toContain('Paseo Ahumada');
      await pausa(1500);
    });

    await etapa('Detalle y cambio de estado', async () => {
      paso('Detalle (/reporte/:id): foto, mapa, dirección, clima y estado de sincronización');
      await tocarPrimeraTarjeta(driver);
      await esperarUrl(driver, '/reporte/');
      await esperar(driver, '[data-prueba="titulo-detalle"]');
      await pausa(2500);
      await capturar(driver, '11-detalle');
      paso('Cambio de estado a "En revisión": PATCH a la API con solo el campo estado');
      await tocar(driver, 'button[data-prueba="estado-revision"]');
      await pausa(2000);
      expect(await textoDe(driver, '[data-prueba="estado-detalle"]')).toContain('En revisión');
      await capturar(driver, '12-estado');
      await driver.execute(() => window.scrollTo(0, 0));
      await tocar(driver, 'ion-back-button[data-prueba="volver"]');
      await esperarUrl(driver, '/tabs/reportes');
      await pausa(1200);
    });

    await etapa('Modo sin conexión con cola', async () => {
      paso('Se corta internet en el emulador: chip Offline y aviso, gracias a @capacitor/network');
      red(false);
      await driver.waitUntil(async () => (await textoDe(driver, '[data-prueba="chip-red"]')).includes('Offline'), {
        timeout: 30_000,
        timeoutMsg: 'La app no detectó la falta de conexión',
      });
      await pausa(1500);
      await capturar(driver, '13-offline');
      paso('Sin conexión se puede seguir reportando: el reporte queda en la cola local');
      await tocar(driver, 'ion-tab-button[data-prueba="tab-nuevo"]');
      await esperarUrl(driver, '/tabs/nuevo');
      await pausa(2500);
      await escribir(driver, 'ion-input[data-prueba="campo-titulo"] input', 'Luminaria apagada en Plaza de Armas');
      await tocar(driver, 'ion-select[data-prueba="campo-categoria"]');
      await pausa(1000);
      await tocarTexto(driver, '.action-sheet-button', 'Luminaria apagada');
      await pausa(600);
      await escribir(driver, 'ion-textarea[data-prueba="campo-descripcion"] textarea', 'Dos postes sin luz en la esquina norte de la plaza.');
      await tocar(driver, 'ion-button[data-prueba="guardar"]');
      await esperarUrl(driver, '/tabs/reportes', 20_000);
      await pausa(1500);
      await capturar(driver, '14-pendiente');
      await tocar(driver, 'ion-tab-button[data-prueba="tab-resumen"]');
      await pausa(1500);
      expect(await textoDe(driver, '[data-prueba="pendientes"]')).toMatch(/^[1-9]\d* cambios? pendientes?/);
      await capturar(driver, '15-resumen-pendiente');
    });

    await etapa('Sincronización automática al volver internet', async () => {
      paso('Vuelve internet: la cola se envía sola a la API y el contador queda en 0');
      red(true);
      await driver.waitUntil(async () => (await textoDe(driver, '[data-prueba="pendientes"]')).startsWith('0'), {
        timeout: 60_000,
        timeoutMsg: 'La cola no se sincronizó al volver la conexión',
      });
      await pausa(2000);
      await capturar(driver, '16-sincronizado');
    });

    await etapa('Búsqueda de dirección con debounce y cancelación', async () => {
      paso('Sin GPS se puede buscar la dirección: debounce + switchMap cancelan las búsquedas anteriores');
      await tocar(driver, 'ion-tab-button[data-prueba="tab-nuevo"]');
      await esperarUrl(driver, '/tabs/nuevo');
      await pausa(1500);
      await tocar(driver, 'ion-button[data-prueba="buscar-direccion"]');
      const campo = await esperar(driver, 'ion-searchbar[data-prueba="buscador-direccion"] input');
      await campo.click();
      await campo.addValue('Alameda');
      await pausa(650);
      await campo.addValue(' 1050');
      await driver.waitUntil(() => driver.execute(() => document.querySelectorAll('app-formulario ion-item.resultado').length > 0), {
        timeout: 20_000,
        timeoutMsg: 'Nominatim no devolvió resultados',
      });
      await pausa(1800);
      await capturar(driver, '16b-busqueda-direccion');
    });

    await etapa('Monitor de red y caché', async () => {
      paso('Estado de red y caché: latencia, respuestas desde caché, búsquedas canceladas y cola');
      await abrirMenu(driver);
      await pausa(1000);
      await tocarTexto(driver, 'ion-menu ion-item', 'Estado de red y caché');
      await esperarUrl(driver, '/estado');
      await pausa(2500);
      await capturar(driver, '17-monitor');
      await driver.execute(() => document.querySelector('app-estado ion-content')?.scrollToBottom(800));
      await pausa(2000);
      await capturar(driver, '17b-monitor-eventos');
      await tocar(driver, 'app-estado ion-back-button');
      await pausa(1000);
    });

    await etapa('Eliminar con confirmación', async () => {
      paso('Eliminar pide confirmación (ion-alert) y envía DELETE a la API');
      await tocar(driver, 'ion-tab-button[data-prueba="tab-reportes"]');
      await esperarUrl(driver, '/tabs/reportes');
      await pausa(1000);
      const antes = await contarTarjetas(driver);
      await tocarPrimeraTarjeta(driver);
      await esperarUrl(driver, '/reporte/');
      await pausa(1200);
      await tocar(driver, 'ion-button[data-prueba="eliminar"]');
      await pausa(1500);
      await capturar(driver, '18-confirmar-eliminar');
      await tocarTexto(driver, 'ion-alert button', 'Eliminar');
      await esperarUrl(driver, '/tabs/reportes');
      await pausa(2000);
      expect(await contarTarjetas(driver)).toBe(antes - 1);
      paso('Fin de la demostración');
      await capturar(driver, '19-final');
      await pausa(2500);
    });

    const fallas = resultados.filter(r => !r.ok);
    console.log(JSON.stringify(resultados, null, 2));
    expect(fallas).toEqual([]);
  });
});
