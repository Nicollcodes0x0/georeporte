# GeoReporte

Aplicación móvil híbrida para registrar, consultar, filtrar y gestionar **incidencias urbanas en terreno**
(baches, luminarias apagadas, microbasurales, señalética dañada, fugas de agua), con foto, GPS,
dirección y clima automáticos, y funcionamiento sin conexión.

Examen final · Desarrollo de Aplicaciones Móviles (IF206IINF) · Instituto Profesional San Sebastián
Autora: Nicoll Orellana Aguirre · Docente: Bárbara Walker

## Tecnologías

| Capa | Tecnología |
|---|---|
| Framework híbrido | Ionic 9 + Angular 22 (componentes standalone, Signals, RxJS) |
| Puente nativo | Capacitor 8 |
| Periféricos | `@capacitor/camera`, `@capacitor/geolocation`, `@capacitor/network`, `@capacitor/haptics` |
| Almacenamiento offline | `@capacitor/preferences` (caché, cola de sincronización, fotos) |
| Pruebas | Vitest (39 pruebas unitarias), Appium + Jest (demo en emulador Android) |

## APIs utilizadas

| API | URL | Uso |
|---|---|---|
| API REST CRUD de reportes (MockAPI.io) | `https://6b2b40ac087af5a3abc9e76b.mockapi.io/reports` | GET (paginado), POST, PUT, DELETE |
| OpenStreetMap Nominatim | `https://nominatim.openstreetmap.org/reverse` y `/search` | Dirección legible desde el GPS y búsqueda de direcciones |
| Open-Meteo | `https://api.open-meteo.com/v1/forecast` | Temperatura y clima al registrar |
| Teselas OpenStreetMap | `https://tile.openstreetmap.org` | Mapa estático en el detalle |

MockAPI.io guarda de verdad los reportes. No acepta PATCH, así que el cambio de estado se envía con PUT.
`scripts/sembrar-api.mjs` deja la API con los reportes de ejemplo de `db.json` antes de cada demo.
La app también funciona con JSONPlaceholder (`tipo: 'jsonplaceholder'`) y, en desarrollo, con json-server
local (`npm run api`, misma estructura que `db.json`, con PATCH).

## Instalación y ejecución

```bash
npm install            # instala las dependencias desde package.json
npm run api            # (otra terminal) json-server en http://localhost:3000/reports
ionic serve            # o: npm start  → http://localhost:4200
```

### Android

```bash
ionic build            # o: npm run build
npx cap add android    # solo la primera vez
npm run android:configurar   # permisos, allowBackup=false y seguridad de red
npx cap sync android
npx cap open android   # abre Android Studio para ejecutar en el emulador (AVD)
```

### Pruebas

```bash
npm run test:unit      # 39 pruebas unitarias con Vitest
npm run lint           # ESLint + Prettier
npm run test:appium    # demo con Appium en un emulador encendido (requiere el APK compilado)
```

## Demo en emulador (GitHub Actions)

Cada `git push` ejecuta `.github/workflows/demo-emulador.yml`: corre las pruebas unitarias, compila el APK,
abre un emulador Android 15 (Pixel 7 Pro), y Appium recorre la app mientras se graba la pantalla.
El video, las capturas, los registros de Logcat y el APK quedan en la rama **resultados**.

## Presentación

Página explicativa animada en `docs/index.html` (GitHub Pages: https://nicollcodes0x0.github.io/georeporte/).

## Estructura

```
src/app/
  models/report.model.ts        Modelo: Report, ReportStatus, ReportDto, PendingOperation
  core/http.ts                  Interceptor: cabeceras, timeout, reintentos, latencia, errores
  core/monitor-red.ts           Monitor de peticiones (latencia, caché, canceladas, reintentos)
  core/plugins.ts               Tokens de inyección de los plugins de Capacitor
  services/report-api.service.ts      API REST CRUD tipada con DTOs
  services/reports.service.ts         Fachada offline-first (caché + cola + sincronización)
  services/offline-storage.service.ts Preferences: reportes, cola, fotos y caché con vencimiento
  services/peripherals.service.ts     Cámara, GPS, permisos y vibración
  services/geo-enrichment.service.ts  Nominatim + Open-Meteo con caché
  services/network-status.service.ts  Estado de la red (Online/Offline)
  pages/tabs | reportes | formulario | detalle | resumen | estado
  components/tarjeta-reporte    Tarjeta reutilizable de la lista
```
