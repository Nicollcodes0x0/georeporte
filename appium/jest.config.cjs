/**
 * Configuración de Jest para la demo y las pruebas en el emulador con Appium.
 * Un solo emulador y tiempos amplios: abrir el WebView en la nube toma varios segundos.
 */
module.exports = {
  rootDir: __dirname,
  testMatch: ['<rootDir>/pruebas/**/*.test.cjs'],
  testEnvironment: 'node',
  testTimeout: 600_000,
  maxWorkers: 1,
  globalSetup: '<rootDir>/inicio-global.cjs',
  globalTeardown: '<rootDir>/fin-global.cjs',
  verbose: true,
};
