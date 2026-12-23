import { Injectable, inject, signal } from '@angular/core';
import { CameraResultType, CameraSource } from '@capacitor/camera';
import { ImpactStyle, NotificationType } from '@capacitor/haptics';

import { ErrorPeriferico } from '../core/errores';
import { CAMARA, ES_NATIVO, GEOLOCALIZACION, VIBRACION } from '../core/plugins';
import { RegistroService } from '../core/registro';
import type { GeoPoint } from '../models/report.model';

export type EstadoPermiso = 'concedido' | 'pendiente' | 'denegado' | 'no-disponible';

export interface FotoCapturada {
  /** Foto optimizada para ver en el detalle (máx. 1024 px, JPEG 70 %). */
  completa: string;
  /** Miniatura para la lista y la API (máx. 240 px, JPEG 60 %). */
  miniatura: string;
  /** Peso aproximado antes y después de comprimir, en KB. */
  pesoOriginalKb: number;
  pesoFinalKb: number;
}

/** Parámetros de la cámara: limitan memoria y peso desde el origen. */
export const OPCIONES_CAMARA = { quality: 70, width: 1280, height: 1280, correctOrientation: true } as const;
/** Parámetros del GPS: alta precisión con tiempo máximo, y aceptando una posición de hasta 30 s. */
export const OPCIONES_GPS = { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 } as const;

/** Peso aproximado en KB de una imagen en data URL (base64). */
export function pesoKb(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] ?? '';
  return Math.round((base64.length * 3) / 4 / 1024);
}

/** Calcula el tamaño final manteniendo la proporción sin superar el lado máximo. */
export function escalar(ancho: number, alto: number, maximo: number): { ancho: number; alto: number } {
  const factor = Math.min(1, maximo / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * factor), alto: Math.round(alto * factor) };
}

/** Redimensiona y recomprime una imagen con un canvas (reduce el payload de red y el almacenamiento). */
export async function comprimirImagen(dataUrl: string, ladoMaximo: number, calidad: number): Promise<string> {
  try {
    const imagen = new Image();
    imagen.src = dataUrl;
    await imagen.decode();
    const { ancho, alto } = escalar(imagen.naturalWidth, imagen.naturalHeight, ladoMaximo);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const contexto = canvas.getContext('2d');
    if (!contexto) return dataUrl;
    contexto.drawImage(imagen, 0, 0, ancho, alto);
    return canvas.toDataURL('image/jpeg', calidad);
  } catch {
    return dataUrl;
  }
}

/**
 * Servicio de periféricos (patrón Facade sobre los plugins de Capacitor).
 * Las páginas solo llaman a tomarFoto() u obtenerUbicacion(): este servicio se encarga
 * del flujo de permisos checkPermissions() → requestPermissions(), de los parámetros
 * de rendimiento y de convertir cada falla en un mensaje amigable, sin cerrar la app.
 */
@Injectable({ providedIn: 'root' })
export class PeripheralsService {
  private readonly camara = inject(CAMARA);
  private readonly gps = inject(GEOLOCALIZACION);
  private readonly vibracion = inject(VIBRACION);
  private readonly registro = inject(RegistroService);

  readonly permisoCamara = signal<EstadoPermiso>('pendiente');
  readonly permisoUbicacion = signal<EstadoPermiso>('pendiente');

  private readonly esNativo = inject(ES_NATIVO);

  /** Revisa los permisos sin pedirlos (para mostrarlos en la pantalla de estado). */
  async revisarPermisos(): Promise<void> {
    if (!this.esNativo) return;
    try {
      const camara = await this.camara.checkPermissions();
      this.permisoCamara.set(traducir(camara.camera));
      const ubicacion = await this.gps.checkPermissions();
      this.permisoUbicacion.set(traducir(ubicacion.location));
    } catch (error) {
      this.registro.advertencia('permisos', 'No se pudieron revisar los permisos', error);
    }
  }

  /** Toma una foto con la cámara o la elige desde la galería, y la comprime. */
  async tomarFoto(origen: 'camara' | 'galeria'): Promise<FotoCapturada> {
    if (origen === 'camara') await this.asegurarPermisoCamara();
    let original: string;
    try {
      const foto = await this.camara.getPhoto({
        ...OPCIONES_CAMARA,
        resultType: CameraResultType.DataUrl,
        source: origen === 'camara' ? CameraSource.Camera : CameraSource.Photos,
        allowEditing: false,
        saveToGallery: false,
      });
      if (!foto.dataUrl) throw new ErrorPeriferico('La cámara no devolvió una imagen', 'desconocido');
      original = foto.dataUrl;
    } catch (error) {
      throw this.errorCamara(error);
    }
    const [completa, miniatura] = await Promise.all([
      comprimirImagen(original, 1024, 0.7),
      comprimirImagen(original, 240, 0.6),
    ]);
    const resultado = { completa, miniatura, pesoOriginalKb: pesoKb(original), pesoFinalKb: pesoKb(completa) };
    this.registro.info(
      'camara',
      `Foto lista: ${resultado.pesoOriginalKb} KB → ${resultado.pesoFinalKb} KB (miniatura ${pesoKb(miniatura)} KB)`,
    );
    return resultado;
  }

  /** Obtiene latitud, longitud y precisión. Si la alta precisión tarda demasiado, reintenta con precisión normal. */
  async obtenerUbicacion(): Promise<GeoPoint> {
    await this.asegurarPermisoUbicacion();
    const inicio = performance.now();
    try {
      const posicion = await this.gps.getCurrentPosition(OPCIONES_GPS).catch(async (error) => {
        if (codigoError(error) !== 3) throw error;
        this.registro.advertencia('gps', 'Alta precisión sin respuesta; se intenta con precisión normal');
        return this.gps.getCurrentPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 120_000 });
      });
      const punto = {
        latitud: posicion.coords.latitude,
        longitud: posicion.coords.longitude,
        precision: Math.round(posicion.coords.accuracy),
      };
      this.registro.info('gps', `Ubicación en ${Math.round(performance.now() - inicio)} ms (±${punto.precision} m)`);
      return punto;
    } catch (error) {
      throw this.errorGps(error);
    }
  }

  /** Vibración breve al confirmar una acción (si el dispositivo no vibra, no pasa nada). */
  async confirmarConVibracion(tipo: 'exito' | 'impacto' = 'exito'): Promise<void> {
    try {
      if (tipo === 'exito') await this.vibracion.notification({ type: NotificationType.Success });
      else await this.vibracion.impact({ style: ImpactStyle.Medium });
    } catch {
      // Sin motor de vibración: se ignora.
    }
  }

  private async asegurarPermisoCamara(): Promise<void> {
    if (!this.esNativo) return;
    let estado = (await this.camara.checkPermissions()).camera;
    if (estado === 'prompt' || estado === 'prompt-with-rationale') {
      estado = (await this.camara.requestPermissions({ permissions: ['camera'] })).camera;
    }
    this.permisoCamara.set(traducir(estado));
    if (estado === 'denied') {
      throw new ErrorPeriferico(
        'Permiso de cámara denegado. Actívalo en Ajustes > Apps > GeoReporte > Permisos.',
        'permiso-denegado',
      );
    }
  }

  private async asegurarPermisoUbicacion(): Promise<void> {
    if (!this.esNativo) return;
    let estado = (await this.gps.checkPermissions()).location;
    if (estado === 'prompt' || estado === 'prompt-with-rationale') {
      estado = (await this.gps.requestPermissions({ permissions: ['location'] })).location;
    }
    this.permisoUbicacion.set(traducir(estado));
    if (estado === 'denied') {
      throw new ErrorPeriferico(
        'Permiso de ubicación denegado. Puedes buscar la dirección manualmente.',
        'permiso-denegado',
      );
    }
  }

  private errorCamara(error: unknown): ErrorPeriferico {
    if (error instanceof ErrorPeriferico) return error;
    const mensaje = String((error as Error)?.message ?? error).toLowerCase();
    if (mensaje.includes('cancel')) return new ErrorPeriferico('No se tomó ninguna foto', 'cancelado');
    if (mensaje.includes('denied') || mensaje.includes('permission')) {
      return new ErrorPeriferico('Permiso de cámara denegado', 'permiso-denegado');
    }
    if (mensaje.includes('no camera') || mensaje.includes('not available') || mensaje.includes('unavailable')) {
      return new ErrorPeriferico(
        'Este dispositivo no tiene cámara disponible. Puedes elegir una foto de la galería.',
        'no-disponible',
      );
    }
    this.registro.error('camara', 'Error al usar la cámara', error);
    return new ErrorPeriferico('No se pudo usar la cámara', 'desconocido');
  }

  private errorGps(error: unknown): ErrorPeriferico {
    if (error instanceof ErrorPeriferico) return error;
    const codigo = codigoError(error);
    const mensaje = String((error as Error)?.message ?? '').toLowerCase();
    if (codigo === 1 || mensaje.includes('denied'))
      return new ErrorPeriferico('Permiso de ubicación denegado', 'permiso-denegado');
    if (codigo === 3 || mensaje.includes('timeout')) {
      return new ErrorPeriferico(
        'El GPS tardó demasiado. Sal a un lugar abierto o busca la dirección.',
        'tiempo-agotado',
      );
    }
    if (codigo === 2 || mensaje.includes('location services') || mensaje.includes('unavailable')) {
      return new ErrorPeriferico('El GPS está desactivado o no disponible', 'no-disponible');
    }
    this.registro.error('gps', 'Error al obtener la ubicación', error);
    return new ErrorPeriferico('No se pudo obtener la ubicación', 'desconocido');
  }
}

function traducir(estado: string): EstadoPermiso {
  if (estado === 'granted' || estado === 'limited') return 'concedido';
  if (estado === 'denied') return 'denegado';
  return 'pendiente';
}

function codigoError(error: unknown): number | undefined {
  const codigo = (error as { code?: number | string })?.code;
  return typeof codigo === 'number' ? codigo : undefined;
}
