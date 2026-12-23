/**
 * Prepara la API de MockAPI para la demo: borra los reportes que existan y carga los de ejemplo de db.json.
 * Así cada grabación parte del mismo estado.   node scripts/sembrar-api.mjs
 */
import { readFileSync } from 'node:fs';

const entorno = readFileSync('src/environments/environment.prod.ts', 'utf8');
const url = entorno.match(/reportes:\s*'([^']+)'/)?.[1];
if (!url || !url.includes('mockapi.io')) {
  console.log(`API de reportes: ${url} (no es MockAPI, no se prepara)`);
  process.exit(0);
}
const actuales = await fetch(url).then(r => (r.ok ? r.json() : []), () => []);
for (const r of Array.isArray(actuales) ? actuales : []) {
  const res = await fetch(`${url}/${r.id}`, { method: 'DELETE' });
  console.log(`DELETE ${r.id} → ${res.status}`);
}
const { reports } = JSON.parse(readFileSync('db.json', 'utf8'));
for (const { id, ...reporte } of [...reports].reverse()) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reporte) });
  const guardado = await r.json().catch(() => ({}));
  console.log(`POST ${reporte.titulo} → ${r.status} (guardó el título: ${guardado.titulo === reporte.titulo ? 'sí' : 'NO'})`);
}
