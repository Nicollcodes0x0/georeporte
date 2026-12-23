/**
 * Configuración del entorno de desarrollo (ionic serve).
 *
 * reportes: API REST CRUD de reportes. En desarrollo se usa json-server local (npm run api),
 * que guarda de verdad los cambios en db.json. Para usar MockAPI.io basta con pegar la URL del
 * recurso (por ejemplo https://<id>.mockapi.io/api/v1/reports) y cambiar tipo a 'mockapi'.
 */
export const environment = {
  production: false,
  api: {
    reportes: 'http://localhost:3000/reports',
    tipo: 'json-server' as 'json-server' | 'mockapi' | 'jsonplaceholder',
    geocodificacion: 'https://nominatim.openstreetmap.org',
    clima: 'https://api.open-meteo.com/v1/forecast',
  },
};
