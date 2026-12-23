import { HttpContextToken, HttpErrorResponse, HttpResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { TimeoutError, catchError, retry, tap, throwError, timeout, timer } from 'rxjs';

import { ErrorApi } from './errores';
import { MonitorRedService } from './monitor-red';
import { RegistroService } from './registro';

/** Tiempo máximo de espera (ms). Cada petición puede ajustarlo con HttpContext. */
export const TIEMPO_ESPERA = new HttpContextToken<number>(() => 8000);
/** Cantidad de reintentos ante fallos transitorios (solo métodos idempotentes). */
export const REINTENTOS = new HttpContextToken<number>(() => 2);

const METODOS_IDEMPOTENTES = ['GET', 'PUT', 'DELETE', 'HEAD'];
const HOST_LOCAL = /^(localhost|127\.0\.0\.1|10\.0\.2\.2)$/;

/** Solo se permiten conexiones HTTPS, salvo el servidor local de desarrollo. */
export function esUrlSegura(url: string): boolean {
  try {
    const destino = new URL(url, 'https://localhost');
    return destino.protocol === 'https:' || (destino.protocol === 'http:' && HOST_LOCAL.test(destino.hostname));
  } catch {
    return false;
  }
}

/** Convierte cualquier error HTTP en un ErrorApi con mensaje comprensible (2xx/4xx/5xx). */
export function convertirError(error: unknown): ErrorApi {
  if (error instanceof ErrorApi) return error;
  if (error instanceof TimeoutError) return new ErrorApi('El servidor tardó demasiado en responder', 408);
  if (error instanceof HttpErrorResponse) {
    const s = error.status;
    if (s === 0) return new ErrorApi('Sin conexión con el servidor. Revisa tu internet', 0);
    if (s === 400 || s === 422) return new ErrorApi('Los datos enviados no son válidos', s);
    if (s === 401 || s === 403) return new ErrorApi('No tienes permiso para esta acción', s);
    if (s === 404) return new ErrorApi('El reporte ya no existe en el servidor', s);
    if (s === 429) return new ErrorApi('Demasiadas solicitudes. Intenta en unos segundos', s);
    if (s < 500) return new ErrorApi('El servidor rechazó la solicitud', s);
    return new ErrorApi('El servidor tuvo un problema. Intenta más tarde', s);
  }
  return new ErrorApi('Ocurrió un error de comunicación', 0);
}

/** Espera creciente entre reintentos: 400 ms, 800 ms, 1600 ms... */
export function esperaReintento(intento: number): number {
  return 400 * 2 ** (intento - 1);
}

function tamanoRespuesta(evento: HttpResponse<unknown>): number {
  const largo = evento.headers.get('Content-Length');
  if (largo) return Number(largo);
  try {
    return JSON.stringify(evento.body ?? '').length;
  } catch {
    return 0;
  }
}

/**
 * Interceptor HTTP central (patrón Chain of Responsibility de Angular):
 * - bloquea conexiones no seguras y agrega cabeceras comunes (Accept / Content-Type);
 * - aplica tiempo máximo de espera y reintentos con espera creciente ante fallos transitorios;
 * - mide la latencia de cada petición y la envía al monitor de red;
 * - unifica el manejo de errores en ErrorApi.
 */
export const apiInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  const monitor = inject(MonitorRedService);
  const registro = inject(RegistroService);

  if (!esUrlSegura(peticion.url)) {
    return throwError(() => new ErrorApi('Se bloqueó una conexión no segura (se requiere HTTPS)', -1));
  }

  const cabeceras: Record<string, string> = { Accept: 'application/json' };
  if (peticion.body && !(peticion.body instanceof FormData)) cabeceras['Content-Type'] = 'application/json';
  const conCabeceras = peticion.clone({ setHeaders: cabeceras });

  const inicio = performance.now();
  const reintentos = METODOS_IDEMPOTENTES.includes(peticion.method) ? peticion.context.get(REINTENTOS) : 0;

  return siguiente(conCabeceras).pipe(
    timeout(peticion.context.get(TIEMPO_ESPERA)),
    retry({
      count: reintentos,
      delay: (error, intento) => {
        const convertido = convertirError(error);
        if (!convertido.esTransitorio) return throwError(() => error);
        monitor.registrar({
          url: peticion.urlWithParams,
          metodo: peticion.method,
          estado: convertido.estado,
          duracionMs: Math.round(performance.now() - inicio),
          bytes: 0,
          resultado: 'reintento',
        });
        registro.advertencia('http', `Reintento ${intento} de ${peticion.method} ${peticion.url}`);
        return timer(esperaReintento(intento));
      },
    }),
    tap((evento) => {
      if (evento instanceof HttpResponse) {
        monitor.registrar({
          url: peticion.urlWithParams,
          metodo: peticion.method,
          estado: evento.status,
          duracionMs: Math.round(performance.now() - inicio),
          bytes: tamanoRespuesta(evento),
          resultado: 'ok',
        });
      }
    }),
    catchError((error) => {
      const convertido = convertirError(error);
      monitor.registrar({
        url: peticion.urlWithParams,
        metodo: peticion.method,
        estado: convertido.estado,
        duracionMs: Math.round(performance.now() - inicio),
        bytes: 0,
        resultado: 'error',
      });
      registro.error('http', `${peticion.method} ${peticion.url} falló (${convertido.estado})`, convertido.message);
      return throwError(() => convertido);
    }),
  );
};
