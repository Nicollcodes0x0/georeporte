/**
 * Configuración de producción (ng build y la app de Android).
 *
 * reportes: API REST CRUD externa. Por defecto se usa My JSON Server, que publica como API REST
 * el archivo db.json del repositorio público de GitHub (sin cuentas ni pagos).
 * My JSON Server responde a GET, POST, PUT, PATCH y DELETE, pero no guarda las escrituras:
 * la app conserva cada cambio en su caché local (offline-first), así que el flujo funciona igual.
 * Con MockAPI.io los cambios quedan guardados en el servidor: pega la URL del recurso
 * y cambia paginacion a 'mockapi'.
 */
export const environment = {
  production: true,
  api: {
    reportes: 'https://my-json-server.typicode.com/nicollcodes0x0/georeporte/reports',
    paginacion: 'json-server' as 'json-server' | 'mockapi',
    geocodificacion: 'https://nominatim.openstreetmap.org',
    clima: 'https://api.open-meteo.com/v1/forecast',
  },
};
