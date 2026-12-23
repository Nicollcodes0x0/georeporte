import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';

import { ErrorApi } from '../core/errores';
import { RegistroService } from '../core/registro';
import type { PendingOperation, Report, ReportCategory, ReportDraft, ReportStatus } from '../models/report.model';

import { NetworkStatusService } from './network-status.service';
import { OfflineStorageService } from './offline-storage.service';
import { ReportApiService } from './report-api.service';

export interface Filtros {
  texto: string;
  estado: ReportStatus | 'todos';
  categoria: ReportCategory | 'todas';
  soloAlta: boolean;
}

export const FILTROS_INICIALES: Filtros = { texto: '', estado: 'todos', categoria: 'todas', soloAlta: false };

/** Quita tildes y pasa a minúsculas para buscar sin importar cómo se escriba. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function aplicarFiltros(reportes: Report[], f: Filtros): Report[] {
  const texto = normalizar(f.texto);
  return reportes.filter(
    (r) =>
      (f.estado === 'todos' || r.estado === f.estado) &&
      (f.categoria === 'todas' || r.categoria === f.categoria) &&
      (!f.soloAlta || r.prioridad === 'alta') &&
      (!texto || normalizar(`${r.titulo} ${r.descripcion} ${r.direccion ?? ''}`).includes(texto)),
  );
}

/**
 * Combina los reportes locales con los recibidos de la API.
 * Regla "gana el cambio más reciente": si el reporte local tiene cambios pendientes
 * o es más nuevo que el remoto, se conserva el local (no se pierden ediciones offline).
 */
export function combinar(locales: Report[], remotos: Report[], eliminados: Set<string>): Report[] {
  const porRemoto = new Map(locales.filter((r) => r.remoteId).map((r) => [r.remoteId as string, r]));
  const resultado = [...locales];
  for (const remoto of remotos) {
    if (!remoto.remoteId || eliminados.has(remoto.remoteId)) continue;
    const local = porRemoto.get(remoto.remoteId);
    if (!local) {
      resultado.push(remoto);
      continue;
    }
    const localGana = local.sync !== 'sincronizado' || local.actualizadoEn > remoto.actualizadoEn;
    if (!localGana) {
      const indice = resultado.indexOf(local);
      resultado[indice] = {
        ...remoto,
        id: local.id,
        tieneFoto: local.tieneFoto,
        miniatura: remoto.miniatura ?? local.miniatura,
      };
    }
  }
  return ordenar(resultado);
}

export function ordenar(reportes: Report[]): Report[] {
  return [...reportes].sort((a, b) => b.creadoEn.localeCompare(a.creadoEn));
}

/**
 * Fachada de reportes (patrón Facade + estado reactivo con Signals).
 * Las páginas solo usan esta clase: no saben si un dato viene de la caché, de la API o de la cola offline.
 *
 * Estrategia offline-first:
 * 1. Al abrir la app se muestran al instante los reportes guardados en el teléfono.
 * 2. En segundo plano se piden los más recientes a la API y se combinan.
 * 3. Cada cambio se guarda primero en el teléfono y entra a una cola; la cola se envía
 *    a la API apenas hay conexión (también automáticamente al recuperar internet).
 */
@Injectable({ providedIn: 'root' })
export class ReportsService {
  private readonly api = inject(ReportApiService);
  private readonly almacenamiento = inject(OfflineStorageService);
  private readonly red = inject(NetworkStatusService);
  private readonly registro = inject(RegistroService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly _reportes = signal<Report[]>([]);
  private readonly _cola = signal<PendingOperation[]>([]);
  readonly reportes = this._reportes.asReadonly();
  readonly cola = this._cola.asReadonly();

  readonly listo = signal(false);
  readonly cargando = signal(false);
  readonly cargandoMas = signal(false);
  readonly sincronizando = signal(false);
  readonly error = signal<string | null>(null);
  readonly hayMas = signal(false);
  readonly ultimaSync = signal<string | null>(null);
  readonly filtros = signal<Filtros>(FILTROS_INICIALES);

  readonly filtrados = computed(() => aplicarFiltros(this._reportes(), this.filtros()));
  readonly pendientes = computed(() => this._cola().length);
  readonly hayFiltros = computed(() => {
    const f = this.filtros();
    return !!f.texto || f.estado !== 'todos' || f.categoria !== 'todas' || f.soloAlta;
  });
  readonly resumen = computed(() => {
    const lista = this._reportes();
    const contar = (fn: (r: Report) => boolean) => lista.filter(fn).length;
    return {
      total: lista.length,
      pendiente: contar((r) => r.estado === 'pendiente'),
      revision: contar((r) => r.estado === 'revision'),
      resuelto: contar((r) => r.estado === 'resuelto'),
      alta: contar((r) => r.prioridad === 'alta' && r.estado !== 'resuelto'),
      sinSincronizar: contar((r) => r.sync !== 'sincronizado'),
    };
  });

  private pagina = 1;
  /** Reintento automático de la cola tras un fallo temporal: 3 s, 6 s, 12 s… hasta 60 s. */
  private esperaReintento = 3000;
  private temporizador?: ReturnType<typeof setTimeout>;
  private eliminados = new Set<string>();
  private iniciado = false;

  async iniciar(): Promise<void> {
    if (this.iniciado) return;
    this.iniciado = true;
    const inicio = performance.now();
    const [reportes, cola, eliminados, ultimaSync] = await Promise.all([
      this.almacenamiento.leerReportes(),
      this.almacenamiento.leerCola(),
      this.almacenamiento.leerEliminados(),
      this.almacenamiento.leerUltimaSync(),
    ]);
    this._reportes.set(ordenar(reportes));
    this._cola.set(cola);
    this.eliminados = new Set(eliminados);
    this.ultimaSync.set(ultimaSync);
    this.listo.set(true);
    this.registro.info(
      'cache',
      `${reportes.length} reportes desde la caché en ${Math.round(performance.now() - inicio)} ms`,
    );

    // Al volver internet se espera un momento a que la red se estabilice y se envía la cola.
    this.red.reconectado.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.esperaReintento = 3000;
      this.programarReintento(1500);
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizador));
    if (this.red.enLinea()) {
      await this.sincronizar();
      await this.refrescar();
    }
  }

  /** Pide la primera página a la API (pull-to-refresh y al abrir la app). */
  async refrescar(): Promise<void> {
    if (!this.red.enLinea()) {
      this.error.set('Sin conexión: se muestran los reportes guardados en el teléfono');
      return;
    }
    this.cargando.set(true);
    this.error.set(null);
    try {
      await this.sincronizar();
      const pagina = await firstValueFrom(this.api.listar(1));
      this.pagina = 1;
      this.hayMas.set(pagina.hayMas);
      await this.reemplazar(combinar(this._reportes(), pagina.reportes, this.eliminados));
      const ahora = new Date().toISOString();
      this.ultimaSync.set(ahora);
      await this.almacenamiento.guardarUltimaSync(ahora);
    } catch (error) {
      this.error.set(mensaje(error, 'No se pudieron actualizar los reportes'));
    } finally {
      this.cargando.set(false);
    }
  }

  /** Paginación: pide la siguiente página (ion-infinite-scroll). */
  async cargarMas(): Promise<void> {
    if (!this.hayMas() || this.cargandoMas() || !this.red.enLinea()) return;
    this.cargandoMas.set(true);
    try {
      const pagina = await firstValueFrom(this.api.listar(this.pagina + 1));
      this.pagina++;
      this.hayMas.set(pagina.hayMas);
      await this.reemplazar(combinar(this._reportes(), pagina.reportes, this.eliminados));
    } catch (error) {
      this.error.set(mensaje(error, 'No se pudieron cargar más reportes'));
    } finally {
      this.cargandoMas.set(false);
    }
  }

  buscarPorId(id: string): Report | undefined {
    return this._reportes().find((r) => r.id === id);
  }

  leerFoto(id: string): Promise<string | null> {
    return this.almacenamiento.leerFoto(id);
  }

  async crear(borrador: ReportDraft, fotoCompleta?: string): Promise<Report> {
    const ahora = new Date().toISOString();
    const reporte: Report = {
      ...limpiar(borrador),
      id: crypto.randomUUID(),
      estado: 'pendiente',
      tieneFoto: !!fotoCompleta,
      creadoEn: ahora,
      actualizadoEn: ahora,
      sync: 'pendiente',
    };
    if (fotoCompleta) await this.almacenamiento.guardarFoto(reporte.id, fotoCompleta);
    await this.reemplazar(ordenar([reporte, ...this._reportes()]));
    await this.encolar('crear', reporte);
    this.registro.info('reportes', `Reporte creado: ${reporte.titulo}`);
    void this.sincronizar();
    return reporte;
  }

  /** Edita un reporte. fotoCompleta: string = nueva foto, null = quitar foto, undefined = sin cambios. */
  async actualizar(id: string, borrador: ReportDraft, fotoCompleta?: string | null): Promise<void> {
    const actual = this.buscarPorId(id);
    if (!actual) return;
    if (fotoCompleta) await this.almacenamiento.guardarFoto(id, fotoCompleta);
    if (fotoCompleta === null) await this.almacenamiento.eliminarFoto(id);
    const editado: Report = {
      ...actual,
      ...limpiar(borrador),
      miniatura: fotoCompleta === null ? undefined : (borrador.miniatura ?? actual.miniatura),
      tieneFoto: fotoCompleta === null ? false : actual.tieneFoto || !!fotoCompleta,
      actualizadoEn: new Date().toISOString(),
      sync: 'pendiente',
    };
    await this.guardarReporte(editado);
    await this.encolar('actualizar', editado);
    void this.sincronizar();
  }

  async cambiarEstado(id: string, estado: ReportStatus): Promise<void> {
    const actual = this.buscarPorId(id);
    if (!actual || actual.estado === estado) return;
    const editado: Report = { ...actual, estado, actualizadoEn: new Date().toISOString(), sync: 'pendiente' };
    await this.guardarReporte(editado);
    await this.encolar('estado', editado);
    void this.sincronizar();
  }

  async eliminar(id: string): Promise<void> {
    const actual = this.buscarPorId(id);
    if (!actual) return;
    await this.reemplazar(this._reportes().filter((r) => r.id !== id));
    await this.almacenamiento.eliminarFoto(id);
    // Si nunca llegó al servidor, basta con olvidar sus operaciones pendientes.
    const colaSinEste = this._cola().filter((op) => op.reportId !== id);
    if (actual.remoteId) {
      colaSinEste.push(nuevaOperacion('eliminar', actual));
      this.eliminados.add(actual.remoteId);
      await this.almacenamiento.guardarEliminados([...this.eliminados]);
    }
    await this.guardarCola(colaSinEste);
    this.registro.info('reportes', `Reporte eliminado: ${actual.titulo}`);
    void this.sincronizar();
  }

  /** Espera a que termine el envío en curso (como máximo maxMs), para informar el resultado al usuario. */
  async esperarSincronizacion(maxMs = 8000): Promise<void> {
    const limite = Date.now() + maxMs;
    await new Promise((r) => setTimeout(r, 50));
    while (this.sincronizando() && Date.now() < limite) await new Promise((r) => setTimeout(r, 100));
  }

  /** Borra los datos locales y vuelve a pedir los reportes a la API. */
  async vaciarCache(): Promise<void> {
    await this.almacenamiento.limpiarTodo();
    this.eliminados.clear();
    this._reportes.set([]);
    this._cola.set([]);
    this.ultimaSync.set(null);
    await this.refrescar();
  }

  /** Envía a la API, en orden, las operaciones guardadas en la cola. */
  async sincronizar(): Promise<void> {
    if (this.sincronizando() || !this.red.enLinea() || this._cola().length === 0) return;
    this.sincronizando.set(true);
    let enviadas = 0;
    try {
      while (this._cola().length > 0) {
        const operacion = this._cola()[0];
        try {
          await this.ejecutar(operacion);
          enviadas++;
          this.esperaReintento = 3000;
          await this.guardarCola(this._cola().slice(1));
        } catch (error) {
          if (error instanceof ErrorApi && error.esTransitorio) {
            // Falla temporal: se conserva la cola y se reintenta al volver la red o en la próxima acción.
            await this.guardarCola([{ ...operacion, intentos: operacion.intentos + 1 }, ...this._cola().slice(1)]);
            this.registro.advertencia('sync', `Sincronización pausada: ${(error as Error).message}`);
            this.programarReintento(this.esperaReintento);
            this.esperaReintento = Math.min(this.esperaReintento * 2, 60_000);
            break;
          }
          // Error definitivo (4xx): se descarta la operación y se marca el reporte.
          await this.marcar(operacion.reportId, 'error');
          await this.guardarCola(this._cola().slice(1));
          this.registro.error('sync', `Operación descartada (${operacion.tipo})`, error);
        }
      }
    } finally {
      this.sincronizando.set(false);
      if (enviadas) this.registro.info('sync', `${enviadas} cambios enviados a la API`);
    }
  }

  private programarReintento(ms: number): void {
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => void this.sincronizar(), ms);
  }

  private async ejecutar(operacion: PendingOperation): Promise<void> {
    if (operacion.tipo === 'eliminar') {
      try {
        if (operacion.remoteId) await firstValueFrom(this.api.eliminar(operacion.remoteId));
      } catch (error) {
        if (!(error instanceof ErrorApi && error.estado === 404)) throw error;
      }
      return;
    }
    const reporte = this.buscarPorId(operacion.reportId);
    if (!reporte) return;
    if (!reporte.remoteId) {
      const remoteId = await firstValueFrom(this.api.crear(reporte));
      await this.guardarReporte({ ...reporte, remoteId, sync: 'sincronizado' });
      return;
    }
    try {
      if (operacion.tipo === 'estado') await firstValueFrom(this.api.cambiarEstado(reporte.remoteId, reporte));
      else await firstValueFrom(this.api.actualizar(reporte.remoteId, reporte));
      await this.marcar(reporte.id, 'sincronizado');
    } catch (error) {
      // El servidor no conoce el reporte (por ejemplo, una API de prueba que no guarda): se vuelve a crear.
      if (!(error instanceof ErrorApi && error.estado === 404)) throw error;
      const remoteId = await firstValueFrom(this.api.crear(reporte));
      await this.guardarReporte({ ...reporte, remoteId, sync: 'sincronizado' });
    }
  }

  private async encolar(tipo: PendingOperation['tipo'], reporte: Report): Promise<void> {
    const cola = this._cola();
    // Si el reporte todavía espera su creación, el POST enviará los datos más recientes: no hace falta otra operación.
    if (cola.some((op) => op.reportId === reporte.id && op.tipo === 'crear')) return;
    // Una edición completa reemplaza a un cambio de estado pendiente del mismo reporte.
    const sinRepetidas = cola.filter(
      (op) => !(op.reportId === reporte.id && (op.tipo === tipo || tipo === 'actualizar')),
    );
    await this.guardarCola([...sinRepetidas, nuevaOperacion(tipo, reporte)]);
  }

  private async marcar(id: string, sync: Report['sync']): Promise<void> {
    const reporte = this.buscarPorId(id);
    if (reporte) await this.guardarReporte({ ...reporte, sync });
  }

  private async guardarReporte(reporte: Report): Promise<void> {
    await this.reemplazar(this._reportes().map((r) => (r.id === reporte.id ? reporte : r)));
  }

  private async reemplazar(reportes: Report[]): Promise<void> {
    this._reportes.set(reportes);
    await this.almacenamiento.guardarReportes(reportes);
  }

  private async guardarCola(cola: PendingOperation[]): Promise<void> {
    this._cola.set(cola);
    await this.almacenamiento.guardarCola(cola);
  }
}

function nuevaOperacion(tipo: PendingOperation['tipo'], reporte: Report): PendingOperation {
  return {
    id: crypto.randomUUID(),
    tipo,
    reportId: reporte.id,
    remoteId: reporte.remoteId,
    intentos: 0,
    creadaEn: new Date().toISOString(),
  };
}

function limpiar(b: ReportDraft): ReportDraft {
  return { ...b, titulo: b.titulo.trim(), descripcion: b.descripcion.trim() };
}

function mensaje(error: unknown, porDefecto: string): string {
  return error instanceof ErrorApi ? error.message : porDefecto;
}
