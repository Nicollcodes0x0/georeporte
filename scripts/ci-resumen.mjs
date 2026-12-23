/** Arma el README de la rama "resultados" con el resultado de cada etapa de la demo. */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const carpeta = process.argv[2] ?? 'resultados';
const leer = archivo => (existsSync(join(carpeta, archivo)) ? readFileSync(join(carpeta, archivo), 'utf8') : null);

const dispositivo = JSON.parse(leer('dispositivo.json') ?? '{}');
const etapas = JSON.parse(leer('demo.json') ?? '[]');
const unitarias = (leer('pruebas-unitarias.log') ?? '').match(/Tests\s+.*?(\d+) passed.*/)?.[0]?.replace(/\x1b\[[0-9;]*m/g, '') ?? '—';
const capturas = existsSync(join(carpeta, 'capturas')) ? readdirSync(join(carpeta, 'capturas')).sort() : [];

const lineas = [
  '# GeoReporte · Demo en emulador Android',
  '',
  `Dispositivo: Android ${dispositivo.android ?? '?'} (API ${dispositivo.api ?? '?'}), ${dispositivo.modelo ?? ''}, pantalla ${dispositivo.pantalla ?? '?'}, WebView ${dispositivo.webview ?? '?'}`,
  '',
  `Pruebas unitarias: ${unitarias}`,
  '',
  `${(leer('api.txt') ?? '').trim()}`,
  '',
  '| Etapa de la demo | Resultado | Tiempo |',
  '|---|---|---|',
  ...etapas.map(e => `| ${e.nombre} | ${e.ok ? 'OK' : 'Falló: ' + e.error} | ${(e.ms / 1000).toFixed(1)} s |`),
  '',
  `Etapas correctas: ${etapas.filter(e => e.ok).length} de ${etapas.length}`,
  '',
  existsSync(join(carpeta, 'demo-georeporte.mp4')) ? 'Video: [demo-georeporte.mp4](demo-georeporte.mp4)' : 'Video: no disponible',
  '',
  'APK para instalar en un teléfono: [GeoReporte.apk](GeoReporte.apk)',
  '',
  '## Capturas',
  ...capturas.map(c => `- [${c}](capturas/${c})`),
];
console.log(lineas.join('\n'));
