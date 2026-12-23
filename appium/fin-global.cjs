/** Después de las pruebas: detiene el servidor de Appium que se abrió al inicio. */
module.exports = async () => {
  const servidor = globalThis.__SERVIDOR_APPIUM__;
  if (!servidor) return;
  try {
    if (process.platform === 'win32') {
      require('node:child_process').execSync(`taskkill /pid ${servidor.pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(-servidor.pid);
    }
  } catch {
    // El servidor ya se había cerrado.
  }
};
