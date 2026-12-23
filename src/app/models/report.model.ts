/**
 * Modelo de datos de GeoReporte (la "M" de MVVM).
 * Son interfaces y tipos de TypeScript: describen la forma de la información
 * sin depender de la interfaz gráfica ni de cómo se guarda.
 */

/** Estado de atención de una incidencia. */
export type ReportStatus = 'pendiente' | 'revision' | 'resuelto';

/** Tipo de incidencia urbana. */
export type ReportCategory = 'bache' | 'luminaria' | 'basural' | 'senaletica' | 'agua' | 'otro';

export type ReportPriority = 'baja' | 'media' | 'alta';

/** Estado de sincronización con la API remota. */
export type SyncState = 'sincronizado' | 'pendiente' | 'error';

export interface GeoPoint {
  latitud: number;
  longitud: number;
  /** Precisión del GPS en metros. */
  precision: number;
}

export interface Weather {
  temperatura: number;
  descripcion: string;
  /** Nombre del ícono de ionicons que representa el clima. */
  icono: string;
}

/** Reporte de incidencia tal como lo usa la app. */
export interface Report {
  /** Identificador local, generado en el teléfono (sirve también sin conexión). */
  id: string;
  /** Identificador en la API remota, cuando ya fue creado allí. */
  remoteId?: string;
  titulo: string;
  descripcion: string;
  categoria: ReportCategory;
  prioridad: ReportPriority;
  estado: ReportStatus;
  ubicacion?: GeoPoint;
  direccion?: string;
  clima?: Weather;
  /** Miniatura comprimida (data URL, ~10 KB) para la lista y la API. */
  miniatura?: string;
  /** Indica si existe la foto completa guardada aparte en el dispositivo. */
  tieneFoto: boolean;
  creadoEn: string;
  actualizadoEn: string;
  sync: SyncState;
}

/** Datos que el usuario completa en el formulario. */
export type ReportDraft = Pick<Report, 'titulo' | 'descripcion' | 'categoria' | 'prioridad'> &
  Partial<Pick<Report, 'ubicacion' | 'direccion' | 'clima' | 'miniatura'>>;

/**
 * DTO (objeto de transferencia) que viaja por HTTP hacia y desde la API REST.
 * Se mantiene separado del modelo para que un cambio en la API no afecte al resto de la app.
 */
export interface ReportDto {
  id?: string | number;
  titulo?: string;
  descripcion?: string;
  categoria?: string;
  prioridad?: string;
  estado?: string;
  latitud?: number | null;
  longitud?: number | null;
  precision?: number | null;
  direccion?: string | null;
  temperatura?: number | null;
  clima?: string | null;
  miniatura?: string | null;
  creadoEn?: string;
  actualizadoEn?: string;
  /** Campos de JSONPlaceholder (/posts), cuando se usa esa API. */
  title?: string;
  body?: string;
}

/** Operación guardada en la cola local mientras no hay conexión. */
export interface PendingOperation {
  id: string;
  tipo: 'crear' | 'actualizar' | 'estado' | 'eliminar';
  reportId: string;
  remoteId?: string;
  intentos: number;
  creadaEn: string;
}

export const CATEGORIAS: Record<ReportCategory, { etiqueta: string; icono: string }> = {
  bache: { etiqueta: 'Bache en calzada', icono: 'construct-outline' },
  luminaria: { etiqueta: 'Luminaria apagada', icono: 'bulb-outline' },
  basural: { etiqueta: 'Microbasural', icono: 'trash-outline' },
  senaletica: { etiqueta: 'Señalética dañada', icono: 'warning-outline' },
  agua: { etiqueta: 'Fuga de agua', icono: 'water-outline' },
  otro: { etiqueta: 'Otro', icono: 'ellipsis-horizontal-circle-outline' },
};

export const ESTADOS: Record<ReportStatus, { etiqueta: string; color: string; icono: string }> = {
  pendiente: { etiqueta: 'Pendiente', color: 'pendiente', icono: 'time-outline' },
  revision: { etiqueta: 'En revisión', color: 'revision', icono: 'eye-outline' },
  resuelto: { etiqueta: 'Resuelto', color: 'resuelto', icono: 'checkmark-circle-outline' },
};

export const PRIORIDADES: Record<ReportPriority, { etiqueta: string; color: string }> = {
  baja: { etiqueta: 'Baja', color: 'medium' },
  media: { etiqueta: 'Media', color: 'warning' },
  alta: { etiqueta: 'Alta', color: 'danger' },
};

export const ORDEN_ESTADOS: ReportStatus[] = ['pendiente', 'revision', 'resuelto'];

/** Valida que un texto sea una categoría conocida; si no, usa "otro". */
export function aCategoria(valor: string | undefined): ReportCategory {
  return valor && valor in CATEGORIAS ? (valor as ReportCategory) : 'otro';
}

export function aEstado(valor: string | undefined): ReportStatus {
  return valor && valor in ESTADOS ? (valor as ReportStatus) : 'pendiente';
}

export function aPrioridad(valor: string | undefined): ReportPriority {
  return valor && valor in PRIORIDADES ? (valor as ReportPriority) : 'media';
}
