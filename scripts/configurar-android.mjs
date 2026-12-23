/**
 * Configura el proyecto nativo de Android después de "npx cap add android".
 * Se puede ejecutar varias veces: solo agrega lo que falta.
 *
 *   node scripts/configurar-android.mjs
 *
 * 1. Declara en AndroidManifest.xml los permisos de cámara, ubicación, estado de red y vibración.
 * 2. Desactiva las copias de seguridad automáticas (android:allowBackup="false").
 * 3. Exige HTTPS en todas las conexiones, salvo localhost y 10.0.2.2 (json-server en desarrollo).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const raiz = process.cwd();
const manifiesto = join(raiz, 'android/app/src/main/AndroidManifest.xml');
const configuracionRed = join(raiz, 'android/app/src/main/res/xml/network_security_config.xml');

if (!existsSync(manifiesto)) {
  console.error('No existe la carpeta android. Primero ejecuta: npx cap add android');
  process.exit(1);
}

let xml = readFileSync(manifiesto, 'utf8');
const cambios = [];

const permisos = [
  ['android.permission.CAMERA', 'cámara'],
  ['android.permission.ACCESS_COARSE_LOCATION', 'ubicación aproximada'],
  ['android.permission.ACCESS_FINE_LOCATION', 'ubicación precisa (GPS)'],
  ['android.permission.ACCESS_NETWORK_STATE', 'estado de la red'],
  ['android.permission.VIBRATE', 'vibración'],
];
const caracteristicas = ['android.hardware.camera', 'android.hardware.location.gps'];

for (const [permiso, nombre] of permisos) {
  if (!xml.includes(`"${permiso}"`)) {
    xml = xml.replace('</manifest>', `    <uses-permission android:name="${permiso}" />\n</manifest>`);
    cambios.push(`permiso de ${nombre}`);
  }
}
for (const caracteristica of caracteristicas) {
  if (!xml.includes(`"${caracteristica}"`)) {
    // required="false": la app se instala aunque el dispositivo no tenga cámara o GPS (degradación controlada).
    xml = xml.replace('</manifest>', `    <uses-feature android:name="${caracteristica}" android:required="false" />\n</manifest>`);
    cambios.push(`característica opcional ${caracteristica}`);
  }
}
if (xml.includes('android:allowBackup="true"')) {
  xml = xml.replace('android:allowBackup="true"', 'android:allowBackup="false"\n        android:fullBackupContent="false"');
  cambios.push('copias de seguridad desactivadas');
}
if (!xml.includes('android:networkSecurityConfig')) {
  xml = xml.replace('<application', '<application\n        android:networkSecurityConfig="@xml/network_security_config"');
  cambios.push('configuración de seguridad de red');
}
writeFileSync(manifiesto, xml);

if (!existsSync(configuracionRed)) {
  mkdirSync(dirname(configuracionRed), { recursive: true });
  writeFileSync(
    configuracionRed,
    `<?xml version="1.0" encoding="utf-8"?>
<!-- Solo conexiones HTTPS, salvo el servidor json-server local usado en desarrollo. -->
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
        <domain includeSubdomains="false">10.0.2.2</domain>
    </domain-config>
</network-security-config>
`,
  );
  cambios.push('network_security_config.xml');
}

console.log(cambios.length ? `Android configurado: ${cambios.join(', ')}.` : 'Android ya estaba configurado.');
