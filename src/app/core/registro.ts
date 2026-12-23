import { Injectable, signal } from '@angular/core';

export type NivelRegistro = 'info' | 'advertencia' | 'error';

export interface EntradaRegistro {
  id: number;
  fecha: string;
  nivel: NivelRegistro;
  origen: string;
  mensaje: string;
}

export const PREFIJO = '[GeoReporte]';
const MAXIMO = 150;

/** Oculta imágenes en base64 para que los registros sean legibles y no expongan fotos. */
export function resumirDetalle(detalle: unknown): string {
  if (detalle === undefined) return '';
  const texto = detalle instanceof Error ? `${detalle.name}: ${detalle.message}` : (JSON.stringify(detalle) ?? '');
  return texto.replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, 'data:image/***');
}

/**
 * Registro de eventos (logger). Escribe en la consola con el prefijo [GeoReporte],
 * que se puede filtrar en Logcat (Android Studio) y en chrome://inspect.
 */
@Injectable({ providedIn: 'root' })
export class RegistroService {
  private readonly _entradas = signal<EntradaRegistro[]>([]);
  readonly entradas = this._entradas.asReadonly();
  private siguiente = 1;

  info(origen: string, mensaje: string, detalle?: unknown): void {
    this.registrar('info', origen, mensaje, detalle);
  }

  advertencia(origen: string, mensaje: string, detalle?: unknown): void {
    this.registrar('advertencia', origen, mensaje, detalle);
  }

  error(origen: string, mensaje: string, detalle?: unknown): void {
    this.registrar('error', origen, mensaje, detalle);
  }

  private registrar(nivel: NivelRegistro, origen: string, mensaje: string, detalle?: unknown): void {
    const extra = resumirDetalle(detalle);
    const linea = `${PREFIJO}[${origen}] ${mensaje}${extra ? ' ' + extra : ''}`;
    if (nivel === 'error') console.error(linea);
    else if (nivel === 'advertencia') console.warn(linea);
    else console.info(linea);
    const entrada: EntradaRegistro = { id: this.siguiente++, fecha: new Date().toISOString(), nivel, origen, mensaje };
    this._entradas.update((lista) => [entrada, ...lista].slice(0, MAXIMO));
  }
}
