/**
 * Configuración de producción (ng build y la app de Android).
 *
 * reportes: API REST CRUD externa.
 * - tipo 'mockapi': MockAPI.io guarda de verdad los reportes (GET paginado, POST, PUT, PATCH, DELETE).
 * - tipo 'jsonplaceholder': JSONPlaceholder responde como una API REST real pero no guarda los cambios;
 *   la app los conserva en su caché local y los da por sincronizados cuando el servidor responde 2xx.
 */
export const environment = {
  production: true,
  api: {
    reportes: 'https://6b2b40ac087af5a3abc9e76b.mockapi.io/reports',
    tipo: 'mockapi' as 'json-server' | 'mockapi' | 'jsonplaceholder',
    geocodificacion: 'https://nominatim.openstreetmap.org',
    clima: 'https://api.open-meteo.com/v1/forecast',
  },
};
