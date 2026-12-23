import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { apiInterceptor } from '../core/http';
import { MonitorRedService } from '../core/monitor-red';
import { PREFERENCIAS } from '../core/plugins';
import { crearPreferenciasEnMemoria } from '../testing/simulados';

import { GeoEnrichmentService, claveCoordenadas, describirClima, formatearDireccion } from './geo-enrichment.service';

const PUNTO = { latitud: -33.43781, longitud: -70.65049, precision: 9 };

describe('GeoEnrichmentService (Nominatim y Open-Meteo)', () => {
  let servicio: GeoEnrichmentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiInterceptor])),
        provideHttpClientTesting(),
        { provide: PREFERENCIAS, useValue: crearPreferenciasEnMemoria().plugin },
      ],
    });
    servicio = TestBed.inject(GeoEnrichmentService);
    http = TestBed.inject(HttpTestingController);
  });

  it('arma una dirección corta: calle + número, comuna', () => {
    expect(formatearDireccion({ address: { road: 'Merced', house_number: '480', city: 'Santiago' } })).toBe(
      'Merced 480, Santiago',
    );
    expect(formatearDireccion({ display_name: 'Plaza, Santiago, Chile' })).toBe('Plaza, Santiago');
  });

  it('traduce los códigos de clima WMO', () => {
    expect(describirClima(0).descripcion).toBe('Despejado');
    expect(describirClima(61).descripcion).toBe('Lluvia');
    expect(describirClima(95).descripcion).toBe('Tormenta');
  });

  it('agrupa puntos cercanos (~11 m) en la misma clave de caché', () => {
    expect(claveCoordenadas(-33.437811, -70.650491)).toBe(claveCoordenadas(-33.437849, -70.650452));
  });

  it('consulta la dirección una sola vez y luego responde desde la caché', async () => {
    const primera = servicio.direccion(PUNTO);
    await new Promise((r) => setTimeout(r));
    const req = http.expectOne((r) => r.url.endsWith('/reverse'));
    expect(req.request.params.get('accept-language')).toBe('es');
    req.flush({ address: { road: 'Paseo Ahumada', house_number: '312', city_district: 'Santiago' } });
    await expect(primera).resolves.toBe('Paseo Ahumada 312, Santiago');

    await expect(servicio.direccion(PUNTO)).resolves.toBe('Paseo Ahumada 312, Santiago');
    http.expectNone((r) => r.url.endsWith('/reverse'));
    expect(TestBed.inject(MonitorRedService).resumen().cache).toBe(1);
  });

  it('obtiene temperatura y condición desde Open-Meteo', async () => {
    const promesa = servicio.clima(PUNTO);
    await new Promise((r) => setTimeout(r));
    http.expectOne((r) => r.url.includes('open-meteo')).flush({ current: { temperature_2m: 26.6, weather_code: 2 } });
    await expect(promesa).resolves.toEqual({
      temperatura: 27,
      descripcion: 'Parcialmente nublado',
      icono: 'partly-sunny-outline',
    });
  });

  it('si la API falla devuelve null sin romper el formulario', async () => {
    const promesa = servicio.direccion(PUNTO);
    await new Promise((r) => setTimeout(r));
    http.expectOne((r) => r.url.endsWith('/reverse')).flush('error', { status: 400, statusText: 'Bad' });
    await expect(promesa).resolves.toBeNull();
  });
});
