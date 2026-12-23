import { Injectable, inject } from '@angular/core';

import { PREFERENCIAS } from '../core/plugins';
import { RegistroService } from '../core/registro';
import type { PendingOperation, Report } from '../models/report.model';

const CLAVES = {
  reportes: 'georeporte.reportes',
  cola: 'georeporte.cola',
  ultimaSync: 'georeporte.ultima-sync',
  eliminados: 'georeporte.eliminados',
  foto: (id: string) => `georeporte.foto.${id}`,
  cache: (clave: string) => `georeporte.cache.${clave}`,
};

interface EntradaCache<T> {
  valor: T;
  expira: number;
}

/**
 * Almacenamiento local con @capacitor/preferences (offline-first).
 * - La lista de reportes se guarda liviana (con miniaturas) para abrir la app al instante.
 * - Las fotos completas se guardan en claves separadas: así la lista no se reescribe entera
 *   cada vez y se carga mucho más rápido.
 * - La cola guarda las operaciones hechas sin conexión para enviarlas al volver internet.
 * - Una caché con vencimiento evita repetir consultas de dirección y clima.
 */
@Injectable({ providedIn: 'root' })
export class OfflineStorageService {
  private readonly preferencias = inject(PREFERENCIAS);
  private readonly registro = inject(RegistroService);

  async leerReportes(): Promise<Report[]> {
    return (await this.leerJson<Report[]>(CLAVES.reportes)) ?? [];
  }

  async guardarReportes(reportes: Report[]): Promise<void> {
    await this.preferencias.set({ key: CLAVES.reportes, value: JSON.stringify(reportes) });
  }

  async leerCola(): Promise<PendingOperation[]> {
    return (await this.leerJson<PendingOperation[]>(CLAVES.cola)) ?? [];
  }

  async guardarCola(cola: PendingOperation[]): Promise<void> {
    await this.preferencias.set({ key: CLAVES.cola, value: JSON.stringify(cola) });
  }

  /** Ids remotos eliminados en este teléfono: no se vuelven a mostrar al refrescar desde la API. */
  async leerEliminados(): Promise<string[]> {
    return (await this.leerJson<string[]>(CLAVES.eliminados)) ?? [];
  }

  async guardarEliminados(ids: string[]): Promise<void> {
    await this.preferencias.set({ key: CLAVES.eliminados, value: JSON.stringify(ids.slice(-500)) });
  }

  async leerFoto(id: string): Promise<string | null> {
    return (await this.preferencias.get({ key: CLAVES.foto(id) })).value;
  }

  async guardarFoto(id: string, dataUrl: string): Promise<void> {
    await this.preferencias.set({ key: CLAVES.foto(id), value: dataUrl });
  }

  async eliminarFoto(id: string): Promise<void> {
    await this.preferencias.remove({ key: CLAVES.foto(id) });
  }

  async leerUltimaSync(): Promise<string | null> {
    return (await this.preferencias.get({ key: CLAVES.ultimaSync })).value;
  }

  async guardarUltimaSync(fecha: string): Promise<void> {
    await this.preferencias.set({ key: CLAVES.ultimaSync, value: fecha });
  }

  /** Lee un valor de la caché si todavía no venció. */
  async leerCache<T>(clave: string): Promise<T | null> {
    const entrada = await this.leerJson<EntradaCache<T>>(CLAVES.cache(clave));
    if (!entrada) return null;
    if (entrada.expira < Date.now()) {
      await this.preferencias.remove({ key: CLAVES.cache(clave) });
      return null;
    }
    return entrada.valor;
  }

  async guardarCache<T>(clave: string, valor: T, duracionMs: number): Promise<void> {
    const entrada: EntradaCache<T> = { valor, expira: Date.now() + duracionMs };
    await this.preferencias.set({ key: CLAVES.cache(clave), value: JSON.stringify(entrada) });
  }

  /** Borra todos los datos locales de la app (reportes, cola, fotos y caché). */
  async limpiarTodo(): Promise<void> {
    const { keys } = await this.preferencias.keys();
    await Promise.all(keys.filter((k) => k.startsWith('georeporte.')).map((key) => this.preferencias.remove({ key })));
    this.registro.info('almacenamiento', 'Datos locales eliminados');
  }

  private async leerJson<T>(clave: string): Promise<T | null> {
    const { value } = await this.preferencias.get({ key: clave });
    if (!value) return null;
    try {
      return JSON.parse(value) as T;
    } catch {
      this.registro.advertencia('almacenamiento', `Dato dañado en ${clave}; se descarta`);
      await this.preferencias.remove({ key: clave });
      return null;
    }
  }
}
