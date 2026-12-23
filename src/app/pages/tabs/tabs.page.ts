import { Component, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addCircle, addCircleOutline, list, listOutline, statsChart, statsChartOutline } from 'ionicons/icons';

import { ReportsService } from '../../services/reports.service';

/** Navegación principal con pestañas (ion-tabs): Reportes, Nuevo y Resumen. */
@Component({
  selector: 'app-tabs',
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom">
        <ion-tab-button tab="reportes" data-prueba="tab-reportes">
          <ion-icon name="list-outline" aria-hidden="true"></ion-icon>
          <ion-label>Reportes</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="nuevo" data-prueba="tab-nuevo">
          <ion-icon name="add-circle-outline" aria-hidden="true"></ion-icon>
          <ion-label>Nuevo</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="resumen" data-prueba="tab-resumen">
          <ion-icon name="stats-chart-outline" aria-hidden="true"></ion-icon>
          <ion-label>Resumen</ion-label>
          @if (reportes.pendientes() > 0) {
            <ion-badge color="secondary">{{ reportes.pendientes() }}</ion-badge>
          }
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
  styles: `
    ion-tab-bar {
      --border: 1px solid var(--gr-borde);
      height: 60px;
    }
    ion-tab-button {
      --color: var(--gr-texto-secundario);
      --color-selected: var(--ion-color-primary);
      font-weight: 600;
    }
  `,
  imports: [IonTabs, IonTabBar, IonTabButton, IonIcon, IonLabel, IonBadge],
})
export class TabsPage {
  protected readonly reportes = inject(ReportsService);

  constructor() {
    addIcons({ list, listOutline, addCircle, addCircleOutline, statsChart, statsChartOutline });
  }
}
