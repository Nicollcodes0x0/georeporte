import { HttpClient, HttpParams, type HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { type Observable, map } from 'rxjs';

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
  const remoteId = dto.id !== undefined && dto.id !== null ? String(dto.id) : undefined;
  const ubicacion =
    typeof dto.latitud === 'number' && typeof dto.longitud === 'number'
      ? { latitud: dto.latitud, longitud: dto.longitud, precision: dto.precision ?? 0 }
      : undefined;
  const ahora = new Date().toISOString();
  return {
    id: remoteId ? `remoto-${remoteId}` : crypto.randomUUID(),
    remoteId,
    titulo: dto.titulo ?? 'Sin título',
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
 * Funciona con json-server / My JSON Server (_page, _limit) y con MockAPI.io (page, limit).
 */
@Injectable({ providedIn: 'root' })
export class ReportApiService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.api.reportes;

  /** GET paginado, ordenado del más reciente al más antiguo. */
  listar(pagina: number, tamano = TAMANO_PAGINA): Observable<PaginaReportes> {
    const mockapi = environment.api.paginacion === 'mockapi';
    const params = new HttpParams({
      fromObject: mockapi
        ? { page: pagina, limit: tamano, sortBy: 'creadoEn', order: 'desc' }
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

  /** PUT: reemplaza el reporte completo (al editarlo). */
  actualizar(remoteId: string, reporte: Report): Observable<void> {
    return this.http
      .put<ReportDto>(`${this.url}/${encodeURIComponent(remoteId)}`, aDto(reporte))
      .pipe(map(() => undefined));
  }

  /** PATCH: cambia solo el estado (Pendiente, En revisión, Resuelto). Envía muy pocos datos. */
  cambiarEstado(remoteId: string, reporte: Report): Observable<void> {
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
