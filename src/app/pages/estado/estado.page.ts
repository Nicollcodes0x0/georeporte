import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, locateOutline, trashBinOutline } from 'ionicons/icons';

import { MonitorRedService } from '../../core/monitor-red';
import { RegistroService } from '../../core/registro';
import { NetworkStatusService } from '../../services/network-status.service';
import { PeripheralsService } from '../../services/peripherals.service';
import { ReportsService } from '../../services/reports.service';

const ETIQUETAS_PERMISO = {
  concedido: 'Concedido',
  pendiente: 'Sin preguntar',
  denegado: 'Denegado',
  'no-disponible': 'No disponible',
};

/**
 * Estado de red y caché: monitor de peticiones HTTP (latencia, caché, cancelaciones, reintentos),
 * cola offline, permisos y registro de eventos. Sirve para depurar y para evidenciar la optimización.
 */
@Component({
  selector: 'app-estado',
  templateUrl: './estado.page.html',
  styleUrl: './estado.page.scss',
  imports: [DatePipe, IonHeader, IonToolbar, IonButtons, IonBackButton, IonTitle, IonContent, IonButton, IonIcon],
})
export class EstadoPage {
  protected readonly red = inject(NetworkStatusService);
  protected readonly monitor = inject(MonitorRedService);
  protected readonly reportes = inject(ReportsService);
  protected readonly perifericos = inject(PeripheralsService);
  protected readonly registro = inject(RegistroService);
  private readonly alertas = inject(AlertController);

  protected readonly etiquetasPermiso = ETIQUETAS_PERMISO;
  protected readonly peticiones = computed(() => this.monitor.peticiones().slice(0, 15));
  protected readonly eventos = computed(() => this.registro.entradas().slice(0, 12));

  constructor() {
    addIcons({ cameraOutline, locateOutline, trashBinOutline });
  }

  ionViewWillEnter(): void {
    void this.perifericos.revisarPermisos();
  }

  protected kb(bytes: number): string {
    return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
  }

  protected async vaciarCache(): Promise<void> {
    const alerta = await this.alertas.create({
      header: '¿Vaciar la caché?',
      message:
        'Se borrarán los reportes guardados en el teléfono y las consultas de dirección y clima. Los cambios pendientes se perderán.',
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Vaciar', role: 'destructive' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    if (role === 'destructive') {
      await this.reportes.vaciarCache();
      this.monitor.limpiar();
    }
  }
}
