import { Injectable, computed, signal } from '@angular/core';

/** Resultado de una petición HTTP, para el monitor de red de la app. */
export interface PeticionRegistrada {
  id: number;
  metodo: string;
  /** Host y ruta, sin parámetros largos. */
  destino: string;
  estado: number;
  duracionMs: number;
  /** Tamaño aproximado de la respuesta en bytes. */
  bytes: number;
  fecha: string;
  resultado: 'ok' | 'error' | 'cache' | 'cancelada' | 'reintento';
}

const MAXIMO = 60;

/** Acorta una URL para mostrarla: host + ruta + parámetros principales. */
export function resumirUrl(url: string): string {
  try {
    const u = new URL(url);
    const query = u.search.length > 40 ? u.search.slice(0, 40) + '…' : u.search;
    return `${u.host}${u.pathname}${query}`;
  } catch {
    return url;
  }
}

/**
 * Monitor de red: guarda cada petición con su latencia, tamaño y resultado.
 * Complementa al panel Network de Chrome DevTools y permite ver dentro de la app
 * el efecto de la caché, la cancelación de búsquedas y los reintentos.
 */
@Injectable({ providedIn: 'root' })
export class MonitorRedService {
  private readonly _peticiones = signal<PeticionRegistrada[]>([]);
  readonly peticiones = this._peticiones.asReadonly();
  private siguiente = 1;

  readonly resumen = computed(() => {
    const lista = this._peticiones();
    const red = lista.filter((p) => p.resultado === 'ok' || p.resultado === 'error');
    const promedio = red.length ? Math.round(red.reduce((t, p) => t + p.duracionMs, 0) / red.length) : 0;
    return {
      total: lista.length,
      red: red.length,
      cache: lista.filter((p) => p.resultado === 'cache').length,
      canceladas: lista.filter((p) => p.resultado === 'cancelada').length,
      reintentos: lista.filter((p) => p.resultado === 'reintento').length,
      errores: lista.filter((p) => p.resultado === 'error').length,
      promedioMs: promedio,
      bytes: red.reduce((t, p) => t + p.bytes, 0),
    };
  });

  registrar(datos: Omit<PeticionRegistrada, 'id' | 'fecha' | 'destino'> & { url: string }): void {
    const { url, ...resto } = datos;
    const entrada: PeticionRegistrada = {
      ...resto,
      id: this.siguiente++,
      fecha: new Date().toISOString(),
      destino: resumirUrl(url),
    };
    this._peticiones.update((lista) => [entrada, ...lista].slice(0, MAXIMO));
  }

  limpiar(): void {
    this._peticiones.set([]);
  }
}
