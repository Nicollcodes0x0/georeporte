import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  AlertController,
  IonBackButton,
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  calendarOutline,
  checkmarkCircleOutline,
  cloudDoneOutline,
  cloudUploadOutline,
  createOutline,
  eyeOutline,
  locationOutline,
  navigateCircleOutline,
  partlySunnyOutline,
  timeOutline,
  trashOutline,
} from 'ionicons/icons';

import { CATEGORIAS, ESTADOS, ORDEN_ESTADOS, PRIORIDADES, type ReportStatus } from '../../models/report.model';
import { PeripheralsService } from '../../services/peripherals.service';
import { ReportsService } from '../../services/reports.service';

const ZOOM = 16;
const TILE = 256;

/** Convierte latitud/longitud en coordenadas de tesela de OpenStreetMap (proyección Web Mercator). */
export function aTesela(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const x = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

/** Vista de detalle de un reporte (/reporte/:id): foto, datos, mapa, cambio de estado, editar y eliminar. */
@Component({
  selector: 'app-detalle',
  templateUrl: './detalle.page.html',
  styleUrl: './detalle.page.scss',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonChip,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class DetallePage {
  /** Parámetro :id de la ruta (withComponentInputBinding lo entrega como input). */
  readonly id = input.required<string>();

  private readonly servicio = inject(ReportsService);
  private readonly perifericos = inject(PeripheralsService);
  private readonly alertas = inject(AlertController);
  private readonly toast = inject(ToastController);
  private readonly router = inject(Router);

  protected readonly reporte = computed(() => this.servicio.buscarPorId(this.id()));
  protected readonly foto = signal<string | null>(null);
  protected readonly estados = ORDEN_ESTADOS.map((e) => ({ valor: e, ...ESTADOS[e] }));
  protected readonly categoria = computed(() => (this.reporte() ? CATEGORIAS[this.reporte()!.categoria] : null));
  protected readonly prioridad = computed(() => (this.reporte() ? PRIORIDADES[this.reporte()!.prioridad] : null));
  protected readonly estadoActual = computed(() => (this.reporte() ? ESTADOS[this.reporte()!.estado] : null));

  /** Mapa estático: 3×3 teselas de OpenStreetMap centradas en el punto del reporte. */
  protected readonly mapa = computed(() => {
    const u = this.reporte()?.ubicacion;
    if (!u) return null;
    const t = aTesela(u.latitud, u.longitud, ZOOM);
    const baseX = Math.floor(t.x) - 1;
    const baseY = Math.floor(t.y) - 1;
    const teselas = [];
    for (let fila = 0; fila < 3; fila++) {
      for (let col = 0; col < 3; col++) {
        teselas.push({ url: `https://tile.openstreetmap.org/${ZOOM}/${baseX + col}/${baseY + fila}.png`, fila, col });
      }
    }
    // Desplazamiento para que el punto quede al centro del recuadro.
    return { teselas, px: (t.x - baseX) * TILE, py: (t.y - baseY) * TILE };
  });

  constructor() {
    addIcons({
      createOutline,
      trashOutline,
      locationOutline,
      calendarOutline,
      partlySunnyOutline,
      cloudDoneOutline,
      cloudUploadOutline,
      timeOutline,
      eyeOutline,
      checkmarkCircleOutline,
      navigateCircleOutline,
    });
    effect(() => {
      const r = this.reporte();
      this.foto.set(r?.miniatura ?? null);
      if (r?.tieneFoto) {
        void this.servicio.leerFoto(r.id).then((completa) => completa && this.foto.set(completa));
      }
    });
  }

  protected async cambiarEstado(estado: ReportStatus): Promise<void> {
    const r = this.reporte();
    if (!r || r.estado === estado) return;
    await this.servicio.cambiarEstado(r.id, estado);
    await this.perifericos.confirmarConVibracion('impacto');
    await this.mostrar(`Estado cambiado a "${ESTADOS[estado].etiqueta}"`, 'success');
  }

  /** Confirmación con ion-alert antes de eliminar (acción destructiva). */
  protected async confirmarEliminar(): Promise<void> {
    const r = this.reporte();
    if (!r) return;
    const alerta = await this.alertas.create({
      header: '¿Eliminar reporte?',
      message: `"${r.titulo}" se eliminará del teléfono y del servidor. Esta acción no se puede deshacer.`,
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        { text: 'Eliminar', role: 'destructive', cssClass: 'boton-alerta-peligro' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    if (role !== 'destructive') return;
    await this.servicio.eliminar(r.id);
    await this.mostrar('Reporte eliminado', 'medium');
    void this.router.navigateByUrl('/tabs/reportes', { replaceUrl: true });
  }

  private async mostrar(mensaje: string, color: string): Promise<void> {
    const t = await this.toast.create({ message: mensaje, duration: 2000, color, position: 'bottom' });
    await t.present();
  }
}
