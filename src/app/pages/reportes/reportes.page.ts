import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import type { InfiniteScrollCustomEvent, RefresherCustomEvent } from '@ionic/angular';
import {
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonFab,
  IonFabButton,
  IonHeader,
  IonIcon,
  IonInfiniteScroll,
  IonInfiniteScrollContent,
  IonLabel,
  IonList,
  IonMenuButton,
  IonRefresher,
  IonRefresherContent,
  IonSearchbar,
  IonSegment,
  IonSegmentButton,
  IonSkeletonText,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add,
  bulbOutline,
  cloudOfflineOutline,
  constructOutline,
  ellipsisHorizontalCircleOutline,
  trashOutline,
  waterOutline,
  documentTextOutline,
  refreshOutline,
  searchOutline,
  warningOutline,
} from 'ionicons/icons';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';

import { TarjetaReporteComponent } from '../../components/tarjeta-reporte/tarjeta-reporte.component';
import { CATEGORIAS, type ReportCategory, type ReportStatus } from '../../models/report.model';
import { NetworkStatusService } from '../../services/network-status.service';
import { FILTROS_INICIALES, ReportsService } from '../../services/reports.service';

/** Cuántas tarjetas se dibujan por tanda (carga diferida con ion-infinite-scroll). */
export const TANDA = 10;

/**
 * Vista de la lista de reportes (la "V" y el "VM" de MVVM):
 * el HTML declara qué mostrar y esta clase expone el estado como señales.
 * Los datos y las reglas viven en ReportsService.
 */
@Component({
  selector: 'app-reportes',
  templateUrl: './reportes.page.html',
  styleUrl: './reportes.page.scss',
  imports: [
    TarjetaReporteComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonSearchbar,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonChip,
    IonIcon,
    IonRefresher,
    IonRefresherContent,
    IonList,
    IonSkeletonText,
    IonInfiniteScroll,
    IonInfiniteScrollContent,
    IonFab,
    IonFabButton,
    IonButton,
  ],
})
export class ReportesPage {
  protected readonly servicio = inject(ReportsService);
  protected readonly red = inject(NetworkStatusService);
  private readonly router = inject(Router);

  protected readonly categorias = Object.entries(CATEGORIAS) as [ReportCategory, { etiqueta: string; icono: string }][];
  protected readonly visibles = signal(TANDA);
  protected readonly mostrados = computed(() => this.servicio.filtrados().slice(0, this.visibles()));
  protected readonly esqueletos = [1, 2, 3, 4];
  protected readonly cargaInicial = computed(
    () => !this.servicio.listo() || (this.servicio.cargando() && this.servicio.reportes().length === 0),
  );

  /** Texto del buscador: se aplica 250 ms después de la última tecla (debounce). */
  private readonly busqueda = new Subject<string>();

  constructor() {
    addIcons({
      add,
      searchOutline,
      cloudOfflineOutline,
      refreshOutline,
      documentTextOutline,
      warningOutline,
      constructOutline,
      bulbOutline,
      trashOutline,
      waterOutline,
      ellipsisHorizontalCircleOutline,
    });
    this.busqueda
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe((texto) => {
        this.servicio.filtros.update((f) => ({ ...f, texto }));
        this.visibles.set(TANDA);
      });
  }

  /** Ciclo de vida de Ionic: se ejecuta cada vez que la vista vuelve a mostrarse. */
  ionViewWillEnter(): void {
    this.visibles.set(TANDA);
  }

  protected buscar(evento: Event): void {
    this.busqueda.next(((evento as CustomEvent).detail.value as string | null) ?? '');
  }

  protected cambiarEstado(evento: Event): void {
    const estado = (evento as CustomEvent).detail.value as ReportStatus | 'todos';
    this.servicio.filtros.update((f) => ({ ...f, estado }));
    this.visibles.set(TANDA);
  }

  protected alternarCategoria(categoria: ReportCategory): void {
    this.servicio.filtros.update((f) => ({ ...f, categoria: f.categoria === categoria ? 'todas' : categoria }));
    this.visibles.set(TANDA);
  }

  protected limpiarFiltros(): void {
    this.servicio.filtros.set(FILTROS_INICIALES);
  }

  /** Pull-to-refresh: pide la primera página a la API. */
  protected async refrescar(evento: RefresherCustomEvent): Promise<void> {
    await this.servicio.refrescar();
    await evento.target.complete();
  }

  /** Carga diferida: primero muestra más tarjetas locales y, al terminarse, pide otra página a la API. */
  protected async cargarMas(evento: InfiniteScrollCustomEvent): Promise<void> {
    if (this.visibles() < this.servicio.filtrados().length) {
      this.visibles.update((v) => v + TANDA);
    } else {
      await this.servicio.cargarMas();
      this.visibles.update((v) => v + TANDA);
    }
    await evento.target.complete();
  }

  protected nuevo(): void {
    void this.router.navigateByUrl('/tabs/nuevo');
  }

  protected reintentar(): void {
    void this.servicio.refrescar();
  }
}
