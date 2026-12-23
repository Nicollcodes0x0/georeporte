import { DecimalPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonMenuButton,
  IonNote,
  IonSearchbar,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTextarea,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  cameraOutline,
  closeCircle,
  imagesOutline,
  locateOutline,
  locationOutline,
  navigateOutline,
  refreshOutline,
  saveOutline,
  searchOutline,
  warningOutline,
} from 'ionicons/icons';
import { Subject, catchError, debounceTime, distinctUntilChanged, filter, finalize, of, switchMap, tap } from 'rxjs';

import { ErrorPeriferico } from '../../core/errores';
import { MonitorRedService } from '../../core/monitor-red';
import {
  CATEGORIAS,
  type GeoPoint,
  PRIORIDADES,
  type ReportCategory,
  type ReportPriority,
  type Weather,
} from '../../models/report.model';
import { GeoEnrichmentService, type LugarEncontrado } from '../../services/geo-enrichment.service';
import { NetworkStatusService } from '../../services/network-status.service';
import { PeripheralsService } from '../../services/peripherals.service';
import { ReportsService } from '../../services/reports.service';

/** Mensajes de validación por campo, claros y específicos. */
export const MENSAJES: Record<'titulo' | 'categoria' | 'descripcion', Record<string, string>> = {
  titulo: {
    required: 'Escribe un título para la incidencia',
    minlength: 'El título debe tener al menos 5 caracteres',
    maxlength: 'El título puede tener hasta 80 caracteres',
  },
  categoria: { required: 'Elige el tipo de incidencia' },
  descripcion: {
    required: 'Describe brevemente el problema',
    minlength: 'Agrega un poco más de detalle (mínimo 10 caracteres)',
    maxlength: 'La descripción puede tener hasta 500 caracteres',
  },
};

/**
 * Formulario para crear (pestaña Nuevo) y editar (/reporte/:id/editar) reportes.
 * Usa formularios reactivos con validaciones por campo, cámara y GPS desde PeripheralsService,
 * y dirección + clima desde GeoEnrichmentService.
 */
@Component({
  selector: 'app-formulario',
  templateUrl: './formulario.page.html',
  styleUrl: './formulario.page.scss',
  imports: [
    ReactiveFormsModule,
    DecimalPipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonBackButton,
    IonTitle,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonTextarea,
    IonSelect,
    IonSelectOption,
    IonButton,
    IonIcon,
    IonLabel,
    IonNote,
    IonSpinner,
    IonSearchbar,
  ],
})
export class FormularioPage {
  /** Parámetro de la ruta /reporte/:id/editar (vacío en la pestaña Nuevo). */
  readonly id = input<string>();

  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastController);
  private readonly reportes = inject(ReportsService);
  private readonly perifericos = inject(PeripheralsService);
  private readonly enriquecimiento = inject(GeoEnrichmentService);
  private readonly monitor = inject(MonitorRedService);
  protected readonly red = inject(NetworkStatusService);

  protected readonly categorias = Object.entries(CATEGORIAS) as [ReportCategory, { etiqueta: string }][];
  protected readonly prioridades = Object.entries(PRIORIDADES) as [ReportPriority, { etiqueta: string }][];

  protected readonly formulario = this.fb.nonNullable.group({
    titulo: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(80)]],
    categoria: ['' as ReportCategory | '', Validators.required],
    prioridad: ['media' as ReportPriority, Validators.required],
    descripcion: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(500)]],
  });

  protected readonly editando = computed(() => !!this.id());
  protected readonly foto = signal<{ completa: string; miniatura: string; detalle: string } | null>(null);
  /** true si en la edición se quitó la foto existente. */
  private fotoQuitada = false;
  private fotoNueva = false;
  protected readonly ubicacion = signal<GeoPoint | null>(null);
  protected readonly direccion = signal<string | null>(null);
  protected readonly clima = signal<Weather | null>(null);

  protected readonly tomandoFoto = signal(false);
  protected readonly ubicando = signal(false);
  protected readonly enriqueciendo = signal(false);
  protected readonly guardando = signal(false);
  protected readonly errorUbicacion = signal<string | null>(null);
  protected readonly modoBusqueda = signal(false);
  protected readonly buscando = signal(false);
  protected readonly resultados = signal<LugarEncontrado[]>([]);

  private readonly textoBusqueda = new Subject<string>();
  private cargadoId: string | null = null;

  constructor() {
    addIcons({
      cameraOutline,
      imagesOutline,
      closeCircle,
      locateOutline,
      locationOutline,
      refreshOutline,
      saveOutline,
      searchOutline,
      navigateOutline,
      warningOutline,
    });

    // Búsqueda de direcciones: debounce de 400 ms + switchMap, que cancela la petición anterior
    // cuando el usuario sigue escribiendo. Solo viaja por la red el texto final.
    this.textoBusqueda
      .pipe(
        debounceTime(400),
        distinctUntilChanged(),
        tap((texto) => {
          if (texto.length < 3) this.resultados.set([]);
        }),
        filter((texto) => texto.length >= 3),
        tap(() => this.buscando.set(true)),
        switchMap((texto) => {
          let terminada = false;
          return this.enriquecimiento.buscar(texto).pipe(
            tap({ complete: () => (terminada = true), error: () => (terminada = true) }),
            catchError(() => of([] as LugarEncontrado[])),
            finalize(() => {
              if (!terminada) {
                this.monitor.registrar({
                  url: `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(texto)}`,
                  metodo: 'GET',
                  estado: 0,
                  duracionMs: 0,
                  bytes: 0,
                  resultado: 'cancelada',
                });
              }
            }),
          );
        }),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((lista) => {
        this.resultados.set(lista);
        this.buscando.set(false);
      });
  }

  /** Ciclo de vida de Ionic: al entrar a la vista se cargan los datos (edición) o se pide el GPS (nuevo). */
  ionViewWillEnter(): void {
    const id = this.id();
    if (id && this.cargadoId !== id) {
      this.cargarParaEditar(id);
    } else if (!id && !this.ubicacion() && !this.ubicando()) {
      void this.obtenerUbicacion();
    }
  }

  protected error(campo: 'titulo' | 'categoria' | 'descripcion'): string | null {
    const control = this.formulario.controls[campo];
    if (!control.invalid || !(control.touched || control.dirty)) return null;
    const clave = Object.keys(control.errors ?? {})[0];
    return MENSAJES[campo][clave] ?? 'Revisa este campo';
  }

  protected async tomarFoto(origen: 'camara' | 'galeria'): Promise<void> {
    if (this.tomandoFoto()) return;
    this.tomandoFoto.set(true);
    try {
      const foto = await this.perifericos.tomarFoto(origen);
      this.foto.set({
        completa: foto.completa,
        miniatura: foto.miniatura,
        detalle: `${foto.pesoOriginalKb} KB → ${foto.pesoFinalKb} KB`,
      });
      this.fotoNueva = true;
      this.fotoQuitada = false;
    } catch (error) {
      if (!(error instanceof ErrorPeriferico && error.motivo === 'cancelado')) {
        await this.mostrar(error instanceof Error ? error.message : 'No se pudo obtener la foto', 'danger');
      }
    } finally {
      this.tomandoFoto.set(false);
    }
  }

  protected quitarFoto(): void {
    this.foto.set(null);
    this.fotoQuitada = this.editando();
    this.fotoNueva = false;
  }

  protected async obtenerUbicacion(): Promise<void> {
    this.ubicando.set(true);
    this.errorUbicacion.set(null);
    try {
      const punto = await this.perifericos.obtenerUbicacion();
      this.modoBusqueda.set(false);
      await this.fijarUbicacion(punto);
    } catch (error) {
      this.errorUbicacion.set(error instanceof Error ? error.message : 'No se pudo obtener la ubicación');
    } finally {
      this.ubicando.set(false);
    }
  }

  protected buscarDireccion(evento: Event): void {
    this.textoBusqueda.next((((evento as CustomEvent).detail.value as string | null) ?? '').trim());
  }

  protected async elegirLugar(lugar: LugarEncontrado): Promise<void> {
    this.resultados.set([]);
    this.modoBusqueda.set(false);
    this.errorUbicacion.set(null);
    await this.fijarUbicacion({ latitud: lugar.latitud, longitud: lugar.longitud, precision: 0 }, lugar.nombre);
  }

  protected async guardar(): Promise<void> {
    if (this.guardando()) return; // evita envíos duplicados
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      await this.mostrar('Revisa los campos marcados en rojo', 'danger');
      return;
    }
    this.guardando.set(true);
    try {
      const valores = this.formulario.getRawValue();
      const borrador = {
        titulo: valores.titulo,
        descripcion: valores.descripcion,
        categoria: valores.categoria as ReportCategory,
        prioridad: valores.prioridad,
        ubicacion: this.ubicacion() ?? undefined,
        direccion: this.direccion() ?? undefined,
        clima: this.clima() ?? undefined,
        miniatura: this.foto()?.miniatura,
      };
      const id = this.id();
      if (id) {
        const foto = this.fotoQuitada ? null : this.fotoNueva ? this.foto()?.completa : undefined;
        await this.reportes.actualizar(id, borrador, foto);
        await this.perifericos.confirmarConVibracion();
        await this.mostrar('Cambios guardados', 'success');
        void this.router.navigate(['/reporte', id], { replaceUrl: true });
      } else {
        const creado = await this.reportes.crear(borrador, this.foto()?.completa);
        await this.perifericos.confirmarConVibracion();
        await this.reportes.esperarSincronizacion();
        const enviado = this.reportes.buscarPorId(creado.id)?.sync === 'sincronizado';
        await this.mostrar(
          enviado
            ? 'Reporte enviado'
            : this.red.enLinea()
              ? 'Reporte guardado. Se enviará cuando el servidor responda'
              : 'Reporte guardado. Se enviará al volver la conexión',
          enviado ? 'success' : 'medium',
        );
        this.limpiar();
        void this.router.navigateByUrl('/tabs/reportes');
      }
    } finally {
      this.guardando.set(false);
    }
  }

  private async fijarUbicacion(punto: GeoPoint, direccionElegida?: string): Promise<void> {
    this.ubicacion.set(punto);
    this.direccion.set(direccionElegida ?? null);
    this.clima.set(null);
    if (!this.red.enLinea()) return;
    this.enriqueciendo.set(true);
    const [direccion, clima] = await Promise.all([
      direccionElegida ? Promise.resolve(direccionElegida) : this.enriquecimiento.direccion(punto),
      this.enriquecimiento.clima(punto),
    ]);
    this.direccion.set(direccion);
    this.clima.set(clima);
    this.enriqueciendo.set(false);
  }

  private cargarParaEditar(id: string): void {
    const reporte = this.reportes.buscarPorId(id);
    if (!reporte) {
      void this.router.navigateByUrl('/tabs/reportes');
      return;
    }
    this.cargadoId = id;
    this.formulario.setValue({
      titulo: reporte.titulo,
      categoria: reporte.categoria,
      prioridad: reporte.prioridad,
      descripcion: reporte.descripcion,
    });
    this.ubicacion.set(reporte.ubicacion ?? null);
    this.direccion.set(reporte.direccion ?? null);
    this.clima.set(reporte.clima ?? null);
    if (reporte.miniatura)
      this.foto.set({ completa: reporte.miniatura, miniatura: reporte.miniatura, detalle: 'Foto actual' });
    if (reporte.tieneFoto) {
      void this.reportes.leerFoto(id).then((completa) => {
        if (completa && !this.fotoNueva) this.foto.update((f) => (f ? { ...f, completa } : f));
      });
    }
  }

  /** Limpieza automática del formulario después de guardar. */
  private limpiar(): void {
    this.formulario.reset({ titulo: '', categoria: '', prioridad: 'media', descripcion: '' });
    this.foto.set(null);
    this.fotoNueva = false;
    this.ubicacion.set(null);
    this.direccion.set(null);
    this.clima.set(null);
    this.resultados.set([]);
  }

  private async mostrar(mensaje: string, color: string): Promise<void> {
    const t = await this.toast.create({ message: mensaje, duration: 2400, color, position: 'bottom' });
    await t.present();
  }
}
