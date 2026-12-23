/**
 * Si la API de reportes es MockAPI y está vacía, carga los reportes de ejemplo de db.json.
 *   node scripts/sembrar-api.mjs
 */
import { readFileSync } from 'node:fs';

const entorno = readFileSync('src/environments/environment.prod.ts', 'utf8');
const url = entorno.match(/reportes:\s*'([^']+)'/)?.[1];
if (!url || !url.includes('mockapi.io')) {
  console.log(`API de reportes: ${url} (no es MockAPI, no se siembra)`);
  process.exit(0);
}
const actuales = await fetch(url).then(r => (r.ok ? r.json() : []), () => []);
if (Array.isArray(actuales) && actuales.length > 0) {
  console.log(`MockAPI ya tiene ${actuales.length} reportes`);
  process.exit(0);
}
const { reports } = JSON.parse(readFileSync('db.json', 'utf8'));
for (const { id, ...reporte } of [...reports].reverse()) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reporte) });
  const guardado = await r.json().catch(() => ({}));
  console.log(`POST ${reporte.titulo} → ${r.status} (guardó el título: ${guardado.titulo === reporte.titulo ? 'sí' : 'NO'})`);
}
