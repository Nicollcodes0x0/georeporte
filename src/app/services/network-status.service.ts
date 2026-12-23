import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { Subject } from 'rxjs';

import { RED } from '../core/plugins';
import { RegistroService } from '../core/registro';

/**
 * Estado de la conectividad con @capacitor/network (patrón Observer).
 * Expone una señal "enLinea" que la interfaz muestra como chip Online/Offline
 * y emite "reconectado" cuando vuelve internet, para sincronizar la cola pendiente.
 */
@Injectable({ providedIn: 'root' })
export class NetworkStatusService {
  private readonly red = inject(RED);
  private readonly registro = inject(RegistroService);

  private readonly _enLinea = signal(true);
  readonly enLinea = this._enLinea.asReadonly();
  private readonly _tipo = signal<string>('desconocido');
  readonly tipo = this._tipo.asReadonly();

  private readonly _reconectado = new Subject<void>();
  readonly reconectado = this._reconectado.asObservable();

  private escucha?: PluginListenerHandle;
  private iniciado = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => void this.escucha?.remove());
  }

  async iniciar(): Promise<void> {
    if (this.iniciado) return;
    this.iniciado = true;
    try {
      const estado = await this.red.getStatus();
      this.actualizar(estado.connected, estado.connectionType);
      this.escucha = await this.red.addListener('networkStatusChange', (e) =>
        this.actualizar(e.connected, e.connectionType),
      );
    } catch (error) {
      this.registro.advertencia('red', 'No se pudo leer el estado de la red', error);
    }
  }

  private actualizar(conectado: boolean, tipo: string): void {
    const antes = this._enLinea();
    this._enLinea.set(conectado);
    this._tipo.set(tipo);
    if (antes !== conectado) {
      this.registro.info('red', conectado ? `Conexión recuperada (${tipo})` : 'Sin conexión');
      if (conectado) this._reconectado.next();
    }
  }
}
