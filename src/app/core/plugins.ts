import { InjectionToken } from '@angular/core';
import { Camera } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Haptics } from '@capacitor/haptics';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';

/**
 * Patrón Adapter + Inyección de dependencias para los plugins de Capacitor.
 * Los servicios no importan los plugins directamente: los reciben por estos tokens.
 * Así, en las pruebas unitarias se reemplazan por versiones simuladas, y la app
 * no depende del hardware real para poder probarse.
 */
export const CAMARA = new InjectionToken<typeof Camera>('Camara', { providedIn: 'root', factory: () => Camera });
export const GEOLOCALIZACION = new InjectionToken<typeof Geolocation>('Geolocalizacion', {
  providedIn: 'root',
  factory: () => Geolocation,
});
export const PREFERENCIAS = new InjectionToken<typeof Preferences>('Preferencias', {
  providedIn: 'root',
  factory: () => Preferences,
});
export const RED = new InjectionToken<typeof Network>('Red', { providedIn: 'root', factory: () => Network });
export const VIBRACION = new InjectionToken<typeof Haptics>('Vibracion', {
  providedIn: 'root',
  factory: () => Haptics,
});

/** true en Android/iOS; false en el navegador (ionic serve), donde no hay permisos nativos que pedir. */
export const ES_NATIVO = new InjectionToken<boolean>('EsNativo', {
  providedIn: 'root',
  factory: () => Capacitor.isNativePlatform(),
});
