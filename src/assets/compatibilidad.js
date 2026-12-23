/*
 * Revisión de compatibilidad (escrita en JavaScript antiguo a propósito, para que funcione en cualquier WebView).
 * GeoReporte usa Angular 22, que necesita Chrome / Android System WebView 107 o más reciente.
 * Si el WebView del dispositivo o emulador es más antiguo, la app quedaría en blanco sin explicación:
 * aquí se muestra un mensaje claro y se registra en la consola (Logcat).
 */
(function () {
  var VERSION_MINIMA = 107;
  var coincidencia = /Chrome\/(\d+)/.exec(navigator.userAgent);
  if (!coincidencia) return;
  var version = parseInt(coincidencia[1], 10);
  if (version >= VERSION_MINIMA) return;

  if (window.console) {
    console.error('[GeoReporte][compatibilidad] WebView ' + version + ' es demasiado antiguo. Se necesita la versión ' + VERSION_MINIMA + ' o superior.');
  }
  document.addEventListener('DOMContentLoaded', function () {
    document.body.innerHTML =
      '<div style="font-family:sans-serif;padding:32px;text-align:center;color:#1e293b">' +
      '<h2>Actualiza Android System WebView</h2>' +
      '<p>Este dispositivo tiene WebView ' + version + '. GeoReporte necesita la versión ' + VERSION_MINIMA + ' o superior.</p>' +
      '<p>Abre Google Play, busca "Android System WebView" y presiona Actualizar.</p></div>';
  });
})();
