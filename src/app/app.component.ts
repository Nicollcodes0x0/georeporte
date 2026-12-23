import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonApp,
  IonBadge,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonMenu,
  IonMenuToggle,
  IonNote,
  IonRouterOutlet,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  checkmarkCircleOutline,
  cloudDoneOutline,
  cloudOfflineOutline,
  eyeOutline,
  flameOutline,
  informationCircleOutline,
  listOutline,
  pulseOutline,
  syncOutline,
  timeOutline,
} from 'ionicons/icons';

import type { ReportStatus } from './models/report.model';
import { NetworkStatusService } from './services/network-status.service';
import { FILTROS_INICIALES, ReportsService } from './services/reports.service';

/**
 * Componente raíz: contiene el menú lateral (ion-menu) y el contenedor de rutas.
 * Al iniciar activa el monitor de red y carga los reportes desde la caché (offline-first).
 */
@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrl: 'app.component.scss',
  imports: [
    RouterLink,
    IonApp,
    IonMenu,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonList,
    IonListHeader,
    IonItem,
    IonIcon,
    IonLabel,
    IonBadge,
    IonNote,
    IonMenuToggle,
    IonRouterOutlet,
  ],
})
export class AppComponent {
  protected readonly red = inject(NetworkStatusService);
  protected readonly reportes = inject(ReportsService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastController);

  protected readonly filtrosRapidos: {
    etiqueta: string;
    icono: string;
    estado: ReportStatus | 'todos';
    soloAlta?: boolean;
  }[] = [
    { etiqueta: 'Todos los reportes', icono: 'list-outline', estado: 'todos' },
    { etiqueta: 'Pendientes', icono: 'time-outline', estado: 'pendiente' },
    { etiqueta: 'En revisión', icono: 'eye-outline', estado: 'revision' },
    { etiqueta: 'Resueltos', icono: 'checkmark-circle-outline', estado: 'resuelto' },
    { etiqueta: 'Prioridad alta', icono: 'flame-outline', estado: 'todos', soloAlta: true },
  ];

  constructor() {
    addIcons({
      listOutline,
      timeOutline,
      eyeOutline,
      checkmarkCircleOutline,
      flameOutline,
      syncOutline,
      pulseOutline,
      informationCircleOutline,
      cloudDoneOutline,
      cloudOfflineOutline,
      alertCircleOutline,
    });
    void this.iniciar();
  }

  private async iniciar(): Promise<void> {
    await this.red.iniciar();
    await this.reportes.iniciar();
  }

  protected aplicarFiltro(estado: ReportStatus | 'todos', soloAlta = false): void {
    this.reportes.filtros.set({ ...FILTROS_INICIALES, estado, soloAlta });
    void this.router.navigateByUrl('/tabs/reportes');
  }

  protected async sincronizarAhora(): Promise<void> {
    if (!this.red.enLinea()) {
      await this.mostrar('Sin conexión. Los cambios se enviarán al volver internet.', 'medium');
      return;
    }
    await this.reportes.refrescar();
    const error = this.reportes.error();
    await this.mostrar(error ?? 'Reportes sincronizados', error ? 'danger' : 'success');
  }

  private async mostrar(mensaje: string, color: string): Promise<void> {
    const t = await this.toast.create({ message: mensaje, duration: 2200, color, position: 'bottom' });
    await t.present();
  }
}
