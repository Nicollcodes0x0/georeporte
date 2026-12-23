/* eslint-disable @typescript-eslint/explicit-module-boundary-types -- dobles de prueba: el tipo lo infiere cada prueba */
import { vi } from 'vitest';

/** Preferences en memoria: reemplaza al almacenamiento del teléfono en las pruebas. */
export function crearPreferenciasEnMemoria() {
  const datos = new Map<string, string>();
  const plugin = {
    get: vi.fn(async ({ key }: { key: string }) => ({ value: datos.get(key) ?? null })),
    set: vi.fn(async ({ key, value }: { key: string; value: string }) => void datos.set(key, value)),
    remove: vi.fn(async ({ key }: { key: string }) => void datos.delete(key)),
    keys: vi.fn(async () => ({ keys: [...datos.keys()] })),
  };
  return { plugin, datos };
}

export function crearRedSimulada(conectado = true) {
  let escucha: ((e: { connected: boolean; connectionType: string }) => void) | undefined;
  return {
    getStatus: vi.fn(async () => ({ connected: conectado, connectionType: conectado ? 'wifi' : 'none' })),
    addListener: vi.fn(async (_: string, fn: typeof escucha) => {
      escucha = fn;
      return { remove: vi.fn() };
    }),
    emitir(connected: boolean) {
      escucha?.({ connected, connectionType: connected ? 'wifi' : 'none' });
    },
  };
}

export const POSICION_SANTIAGO = {
  timestamp: 0,
  coords: {
    latitude: -33.4378,
    longitude: -70.6505,
    accuracy: 9.4,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
};

export function crearGpsSimulado(permiso = 'granted') {
  return {
    checkPermissions: vi.fn(async () => ({ location: permiso, coarseLocation: permiso })),
    requestPermissions: vi.fn(async () => ({
      location: permiso === 'prompt' ? 'granted' : permiso,
      coarseLocation: permiso,
    })),
    getCurrentPosition: vi.fn(async () => POSICION_SANTIAGO),
  };
}

export function crearCamaraSimulada(permiso = 'granted') {
  return {
    checkPermissions: vi.fn(async () => ({ camera: permiso, photos: 'granted' })),
    requestPermissions: vi.fn(async () => ({ camera: permiso === 'prompt' ? 'granted' : permiso, photos: 'granted' })),
    getPhoto: vi.fn(async () => ({
      dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(4000),
      format: 'jpeg',
      saved: false,
    })),
  };
}

export function crearVibracionSimulada() {
  return { impact: vi.fn(async () => undefined), notification: vi.fn(async () => undefined) };
}
