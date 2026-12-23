import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { type Observable, firstValueFrom, map } from 'rxjs';

import { environment } from '../../environments/environment';
import { TIEMPO_ESPERA } from '../core/http';
import { MonitorRedService } from '../core/monitor-red';
import { RegistroService } from '../core/registro';
import type { GeoPoint, Weather } from '../models/report.model';

import { OfflineStorageService } from './offline-storage.service';

interface RespuestaNominatim {
  display_name?: string;
  address?: Record<string, string | undefined>;
}

export interface LugarEncontrado {
  nombre: string;
  latitud: number;
  longitud: number;
}

interface RespuestaOpenMeteo {
  current?: { temperature_2m: number; weather_code: number };
}

/** La dirección casi no cambia: se guarda 24 horas. El clima, 30 minutos. */
const DURACION_DIRECCION = 24 * 60 * 60 * 1000;
const DURACION_CLIMA = 30 * 60 * 1000;

/** Redondea a 4 decimales (~11 m): puntos muy cercanos reutilizan la misma consulta. */
export function claveCoordenadas(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

/** Arma una dirección corta y legible: calle + número, comuna. */
export function formatearDireccion(r: RespuestaNominatim): string | null {
  const a = r.address ?? {};
  const calle = a['road'] ?? a['pedestrian'] ?? a['footway'] ?? a['neighbourhood'];
  const numero = a['house_number'];
  const comuna = a['city_district'] ?? a['suburb'] ?? a['town'] ?? a['city'] ?? a['village'];
  const partes = [calle ? (numero ? `${calle} ${numero}` : calle) : null, comuna].filter(Boolean);
  if (partes.length) return partes.join(', ');
  return r.display_name ? r.display_name.split(',').slice(0, 2).join(',').trim() : null;
}

/** Traduce el código de clima WMO de Open-Meteo a texto e ícono. */
export function describirClima(codigo: number): { descripcion: string; icono: string } {
  if (codigo === 0) return { descripcion: 'Despejado', icono: 'sunny-outline' };
  if (codigo <= 2) return { descripcion: 'Parcialmente nublado', icono: 'partly-sunny-outline' };
  if (codigo === 3) return { descripcion: 'Nublado', icono: 'cloud-outline' };
  if (codigo <= 48) return { descripcion: 'Neblina', icono: 'cloud-outline' };
  if (codigo <= 67 || (codigo >= 80 && codigo <= 82)) return { descripcion: 'Lluvia', icono: 'rainy-outline' };
  if (codigo <= 77 || codigo === 85 || codigo === 86) return { descripcion: 'Nieve', icono: 'snow-outline' };
  return { descripcion: 'Tormenta', icono: 'thunderstorm-outline' };
}

/**
 * Enriquecimiento por ubicación con APIs públicas sin autenticación:
 * - OpenStreetMap Nominatim: geocodificación inversa (coordenadas → calle y comuna) y búsqueda de direcciones;
 * - Open-Meteo: temperatura y condición del clima al registrar la incidencia.
 * Ambas respuestas se guardan en caché para no repetir consultas (y respetar los límites de Nominatim).
 */
@Injectable({ providedIn: 'root' })
export class GeoEnrichmentService {
  private readonly http = inject(HttpClient);
  private readonly almacenamiento = inject(OfflineStorageService);
  private readonly monitor = inject(MonitorRedService);
  private readonly registro = inject(RegistroService);
  private readonly memoria = new Map<string, unknown>();

  async direccion(punto: GeoPoint): Promise<string | null> {
    const clave = `dir:${claveCoordenadas(punto.latitud, punto.longitud)}`;
    return this.conCache(clave, DURACION_DIRECCION, 'nominatim.openstreetmap.org/reverse', async () => {
      const respuesta = await firstValueFrom(
        this.http.get<RespuestaNominatim>(`${environment.api.geocodificacion}/reverse`, {
          params: { format: 'jsonv2', lat: punto.latitud, lon: punto.longitud, zoom: 18, 'accept-language': 'es' },
        }),
      );
      return formatearDireccion(respuesta);
    });
  }

  async clima(punto: GeoPoint): Promise<Weather | null> {
    const clave = `clima:${claveCoordenadas(punto.latitud, punto.longitud)}`;
    return this.conCache(clave, DURACION_CLIMA, 'api.open-meteo.com/v1/forecast', async () => {
      const respuesta = await firstValueFrom(
        this.http.get<RespuestaOpenMeteo>(environment.api.clima, {
          params: {
            latitude: punto.latitud,
            longitude: punto.longitud,
            current: 'temperature_2m,weather_code',
            timezone: 'auto',
          },
        }),
      );
      if (!respuesta.current) return null;
      return {
        temperatura: Math.round(respuesta.current.temperature_2m),
        ...describirClima(respuesta.current.weather_code),
      };
    });
  }

  /**
   * Busca direcciones escritas por el usuario (cuando no hay GPS).
   * El formulario la llama con debounceTime + switchMap: al escribir otra letra,
   * la petición anterior se cancela y solo se consulta el texto final.
   */
  buscar(texto: string): Observable<LugarEncontrado[]> {
    return this.http
      .get<{ display_name: string; lat: string; lon: string }[]>(`${environment.api.geocodificacion}/search`, {
        params: { format: 'jsonv2', q: texto, limit: 5, countrycodes: 'cl', 'accept-language': 'es' },
        context: new HttpContext().set(TIEMPO_ESPERA, 6000),
      })
      .pipe(
        map((lista) =>
          lista.map((l) => ({
            nombre: l.display_name.split(',').slice(0, 3).join(',').trim(),
            latitud: Number(l.lat),
            longitud: Number(l.lon),
          })),
        ),
      );
  }

  private async conCache<T>(
    clave: string,
    duracion: number,
    destino: string,
    consultar: () => Promise<T | null>,
  ): Promise<T | null> {
    if (this.memoria.has(clave)) {
      this.registrarCache(destino);
      return this.memoria.get(clave) as T;
    }
    const guardado = await this.almacenamiento.leerCache<T>(clave);
    if (guardado !== null) {
      this.memoria.set(clave, guardado);
      this.registrarCache(destino);
      return guardado;
    }
    try {
      const valor = await consultar();
      if (valor !== null) {
        this.memoria.set(clave, valor);
        await this.almacenamiento.guardarCache(clave, valor, duracion);
      }
      return valor;
    } catch (error) {
      this.registro.advertencia('apis', `No se pudo consultar ${destino}`, error);
      return null;
    }
  }

  private registrarCache(destino: string): void {
    this.monitor.registrar({
      url: `https://${destino}`,
      metodo: 'GET',
      estado: 200,
      duracionMs: 0,
      bytes: 0,
      resultado: 'cache',
    });
  }
}
