import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonCol,
  IonContent,
  IonGrid,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonRow,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cloudDoneOutline, cloudOfflineOutline, flameOutline, pulseOutline, syncOutline } from 'ionicons/icons';

import { CATEGORIAS, type ReportCategory } from '../../models/report.model';
import { NetworkStatusService } from '../../services/network-status.service';
import { ReportsService } from '../../services/reports.service';

/** Pestaña Resumen: indicadores por estado y categoría, y estado de la sincronización. */
@Component({
  selector: 'app-resumen',
  templateUrl: './resumen.page.html',
  styleUrl: './resumen.page.scss',
  imports: [
    DatePipe,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
    IonSpinner,
  ],
})
export class ResumenPage {
  protected readonly servicio = inject(ReportsService);
  protected readonly red = inject(NetworkStatusService);
  private readonly toast = inject(ToastController);

  protected readonly resumen = this.servicio.resumen;

  protected readonly porcentajes = computed(() => {
    const r = this.resumen();
    const total = r.total || 1;
    return {
      pendiente: (r.pendiente / total) * 100,
      revision: (r.revision / total) * 100,
      resuelto: (r.resuelto / total) * 100,
    };
  });

  protected readonly porCategoria = computed(() => {
    const lista = this.servicio.reportes();
    const filas = (Object.keys(CATEGORIAS) as ReportCategory[]).map((c) => ({
      etiqueta: CATEGORIAS[c].etiqueta,
      icono: CATEGORIAS[c].icono,
      cantidad: lista.filter((r) => r.categoria === c).length,
    }));
    const maximo = Math.max(1, ...filas.map((f) => f.cantidad));
    return filas
      .filter((f) => f.cantidad > 0)
      .sort((a, b) => b.cantidad - a.cantidad)
      .map((f) => ({ ...f, ancho: (f.cantidad / maximo) * 100 }));
  });

  protected readonly urgentes = computed(() =>
    this.servicio
      .reportes()
      .filter((r) => r.prioridad === 'alta' && r.estado !== 'resuelto')
      .slice(0, 3),
  );

  constructor() {
    addIcons({ cloudDoneOutline, cloudOfflineOutline, syncOutline, flameOutline, pulseOutline });
  }

  protected async sincronizar(): Promise<void> {
    await this.servicio.refrescar();
    const error = this.servicio.error();
    const t = await this.toast.create({
      message: error ?? 'Reportes sincronizados',
      color: error ? 'medium' : 'success',
      duration: 2000,
      position: 'bottom',
    });
    await t.present();
  }
}
