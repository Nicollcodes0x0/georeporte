import { HttpClient, HttpParams, type HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { type Observable, map, of } from 'rxjs';

import { environment } from '../../environments/environment';
import { type Report, type ReportDto, aCategoria, aEstado, aPrioridad } from '../models/report.model';

/** Cantidad de reportes por página (ion-infinite-scroll pide la siguiente página al llegar al final). */
export const TAMANO_PAGINA = 10;

export interface PaginaReportes {
  reportes: Report[];
  /** Total informado por el servidor (cabecera X-Total-Count), si existe. */
  total: number | null;
  hayMas: boolean;
}

/** Convierte el DTO de la API en el modelo de la app (mapeo limpio de JSON). */
export function desdeDto(dto: ReportDto): Report {
  // JSONPlaceholder devuelve publicaciones (title, body): se adaptan al modelo como reportes de ejemplo.
  if (dto.titulo === undefined && dto.title !== undefined) {
    const n = Number(dto.id) || 0;
    dto = {
      ...dto,
      titulo: dto.title.charAt(0).toUpperCase() + dto.title.slice(1),
      descripcion: dto.body ?? '',
      categoria: 'otro',
      prioridad: 'media',
      estado: ['pendiente', 'revision', 'resuelto'][n % 3],
      creadoEn: new Date(Date.UTC(2026, 11, 20, 12) - n * 3_600_000).toISOString(),
    };
  }
  const remoteId = dto.id !== undefined && dto.id !== null ? String(dto.id) : undefined;
  const ubicacion =
    typeof dto.latitud === 'number' && typeof dto.longitud === 'number'
      ? { latitud: dto.latitud, longitud: dto.longitud, precision: dto.precision ?? 0 }
      : undefined;
  const ahora = new Date().toISOString();
  return {
    id: remoteId ? `remoto-${remoteId}` : crypto.randomUUID(),
    remoteId,
    titulo: dto.titulo || 'Sin título',
    descripcion: dto.descripcion ?? '',
    categoria: aCategoria(dto.categoria),
    prioridad: aPrioridad(dto.prioridad),
    estado: aEstado(dto.estado),
    ubicacion,
    direccion: dto.direccion ?? undefined,
    clima:
      typeof dto.temperatura === 'number' && dto.clima
        ? { temperatura: dto.temperatura, descripcion: dto.clima, icono: 'partly-sunny-outline' }
        : undefined,
    miniatura: dto.miniatura ?? undefined,
    tieneFoto: false,
    creadoEn: dto.creadoEn ?? ahora,
    actualizadoEn: dto.actualizadoEn ?? dto.creadoEn ?? ahora,
    sync: 'sincronizado',
  };
}

/** Convierte el modelo en el DTO que se envía a la API. */
export function aDto(reporte: Report): ReportDto {
  return {
    titulo: reporte.titulo,
    descripcion: reporte.descripcion,
    categoria: reporte.categoria,
    prioridad: reporte.prioridad,
    estado: reporte.estado,
    latitud: reporte.ubicacion?.latitud ?? null,
    longitud: reporte.ubicacion?.longitud ?? null,
    precision: reporte.ubicacion?.precision ?? null,
    direccion: reporte.direccion ?? null,
    temperatura: reporte.clima?.temperatura ?? null,
    clima: reporte.clima?.descripcion ?? null,
    // Solo la miniatura comprimida (~10 KB): la foto completa nunca viaja por la red.
    miniatura: reporte.miniatura ?? null,
    creadoEn: reporte.creadoEn,
    actualizadoEn: reporte.actualizadoEn,
  };
}

/**
 * Servicio HTTP de la API REST de reportes (CRUD: GET, POST, PUT/PATCH, DELETE).
 * Está tipado con DTOs y es la única parte de la app que conoce las URLs del servidor.
 * Funciona con json-server (_page, _limit), MockAPI.io (page, limit) y JSONPlaceholder (/posts).
 */
@Injectable({ providedIn: 'root' })
export class ReportApiService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.api.reportes;

  /** GET paginado, ordenado del más reciente al más antiguo. */
  listar(pagina: number, tamano = TAMANO_PAGINA): Observable<PaginaReportes> {
    const mockapi = environment.api.tipo === 'mockapi';
    const placeholder = environment.api.tipo === 'jsonplaceholder';
    const params = new HttpParams({
      fromObject: mockapi
        ? { page: pagina, limit: tamano, sortBy: 'creadoEn', order: 'desc' }
        : placeholder
          ? { userId: 1, _page: pagina, _limit: tamano }
          : { _page: pagina, _limit: tamano, _sort: 'creadoEn', _order: 'desc' },
    });
    return this.http.get<ReportDto[]>(this.url, { params, observe: 'response' }).pipe(
      map((respuesta: HttpResponse<ReportDto[]>) => {
        const lista = Array.isArray(respuesta.body) ? respuesta.body : [];
        const totalCabecera = respuesta.headers.get('X-Total-Count');
        const total = totalCabecera ? Number(totalCabecera) : null;
        const hayMas = total !== null ? pagina * tamano < total : lista.length === tamano;
        return { reportes: lista.map(desdeDto), total, hayMas };
      }),
    );
  }

  obtener(remoteId: string): Observable<Report> {
    return this.http.get<ReportDto>(`${this.url}/${encodeURIComponent(remoteId)}`).pipe(map(desdeDto));
  }

  /** POST: crea el reporte y devuelve el id asignado por el servidor. */
  crear(reporte: Report): Observable<string> {
    return this.http.post<ReportDto>(this.url, aDto(reporte)).pipe(map((dto) => String(dto.id)));
  }

  /**
   * JSONPlaceholder responde 201 a un POST pero no guarda el recurso (siempre asigna el id 101):
   * un PUT o PATCH posterior sobre ese id devuelve error. En ese caso no se envía nada.
   */
  private esSimulado(remoteId: string): boolean {
    return environment.api.tipo === 'jsonplaceholder' && Number(remoteId) > 100;
  }

  /** PUT: reemplaza el reporte completo (al editarlo). */
  actualizar(remoteId: string, reporte: Report): Observable<void> {
    if (this.esSimulado(remoteId)) return of(undefined);
    return this.http
      .put<ReportDto>(`${this.url}/${encodeURIComponent(remoteId)}`, aDto(reporte))
      .pipe(map(() => undefined));
  }

  /** PATCH: cambia solo el estado (Pendiente, En revisión, Resuelto). Envía muy pocos datos. */
  cambiarEstado(remoteId: string, reporte: Report): Observable<void> {
    if (this.esSimulado(remoteId)) return of(undefined);
    // MockAPI no acepta PATCH: allí el cambio de estado se envía con PUT.
    if (environment.api.tipo === 'mockapi') return this.actualizar(remoteId, reporte);
    return this.http
      .patch<ReportDto>(`${this.url}/${encodeURIComponent(remoteId)}`, {
        estado: reporte.estado,
        actualizadoEn: reporte.actualizadoEn,
      })
      .pipe(map(() => undefined));
  }

  eliminar(remoteId: string): Observable<void> {
    return this.http.delete(`${this.url}/${encodeURIComponent(remoteId)}`).pipe(map(() => undefined));
  }
}
