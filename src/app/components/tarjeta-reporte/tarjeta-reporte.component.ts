import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonCard, IonChip, IonIcon, IonItem, IonLabel, IonThumbnail } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircleOutline,
  bulbOutline,
  checkmarkCircleOutline,
  cloudUploadOutline,
  constructOutline,
  ellipsisHorizontalCircleOutline,
  eyeOutline,
  locationOutline,
  timeOutline,
  trashOutline,
  warningOutline,
  waterOutline,
} from 'ionicons/icons';

import { CATEGORIAS, ESTADOS, PRIORIDADES, type Report } from '../../models/report.model';

/**
 * Componente reutilizable (arquitectura basada en componentes): una tarjeta de reporte para la lista.
 * Recibe el reporte por input() y no conoce servicios: solo muestra datos.
 */
@Component({
  selector: 'app-tarjeta-reporte',
  templateUrl: './tarjeta-reporte.component.html',
  styleUrl: './tarjeta-reporte.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, IonCard, IonItem, IonThumbnail, IonLabel, IonChip, IonIcon],
})
export class TarjetaReporteComponent {
  readonly reporte = input.required<Report>();

  protected readonly categoria = computed(() => CATEGORIAS[this.reporte().categoria]);
  protected readonly estado = computed(() => ESTADOS[this.reporte().estado]);
  protected readonly prioridad = computed(() => PRIORIDADES[this.reporte().prioridad]);

  constructor() {
    addIcons({
      constructOutline,
      bulbOutline,
      trashOutline,
      warningOutline,
      waterOutline,
      ellipsisHorizontalCircleOutline,
      timeOutline,
      eyeOutline,
      checkmarkCircleOutline,
      locationOutline,
      cloudUploadOutline,
      alertCircleOutline,
    });
  }
}
