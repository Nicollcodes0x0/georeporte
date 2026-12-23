import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TimeoutError, firstValueFrom } from 'rxjs';

import { ErrorApi } from './errores';
import { apiInterceptor, convertirError, esUrlSegura, esperaReintento } from './http';
import { MonitorRedService } from './monitor-red';

describe('Interceptor HTTP', () => {
  it('solo permite HTTPS, salvo el servidor local de desarrollo', () => {
    expect(esUrlSegura('https://api.open-meteo.com/v1')).toBe(true);
    expect(esUrlSegura('http://localhost:3000/reports')).toBe(true);
    expect(esUrlSegura('http://10.0.2.2:3000/reports')).toBe(true);
    expect(esUrlSegura('http://ejemplo.com/datos')).toBe(false);
  });

  it('traduce errores 4xx, 5xx, sin red y tiempo agotado', () => {
    expect(convertirError(new HttpErrorResponse({ status: 0 })).estado).toBe(0);
    expect(convertirError(new HttpErrorResponse({ status: 422 })).message).toContain('no son válidos');
    expect(convertirError(new HttpErrorResponse({ status: 503 })).esTransitorio).toBe(true);
    expect(convertirError(new HttpErrorResponse({ status: 404 })).esTransitorio).toBe(false);
    expect(convertirError(new TimeoutError()).estado).toBe(408);
  });

  it('espera cada vez más entre reintentos', () => {
    expect([1, 2, 3].map(esperaReintento)).toEqual([400, 800, 1600]);
  });

  describe('con HttpClient', () => {
    let http: HttpClient;
    let control: HttpTestingController;
    let monitor: MonitorRedService;

    beforeEach(() => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting()],
      });
      http = TestBed.inject(HttpClient);
      control = TestBed.inject(HttpTestingController);
      monitor = TestBed.inject(MonitorRedService);
    });

    it('bloquea peticiones no seguras sin enviarlas', async () => {
      await expect(firstValueFrom(http.get('http://inseguro.com/x'))).rejects.toBeInstanceOf(ErrorApi);
      control.expectNone('http://inseguro.com/x');
    });

    it('registra latencia y tamaño de cada respuesta en el monitor de red', async () => {
      const promesa = firstValueFrom(http.get('https://api.open-meteo.com/v1/forecast'));
      control.expectOne('https://api.open-meteo.com/v1/forecast').flush({ ok: true });
      await promesa;
      const [p] = monitor.peticiones();
      expect(p).toMatchObject({ metodo: 'GET', estado: 200, resultado: 'ok' });
      expect(p.bytes).toBeGreaterThan(0);
    });

    it('reintenta un GET ante un 503 y luego responde', async () => {
      vi.useFakeTimers();
      const promesa = firstValueFrom(http.get<{ ok: boolean }>('https://servidor.cl/datos'));
      control.expectOne('https://servidor.cl/datos').flush('caído', { status: 503, statusText: 'Unavailable' });
      await vi.advanceTimersByTimeAsync(400);
      control.expectOne('https://servidor.cl/datos').flush({ ok: true });
      await expect(promesa).resolves.toEqual({ ok: true });
      expect(monitor.resumen().reintentos).toBe(1);
      vi.useRealTimers();
    });

    it('no reintenta un POST (evita crear reportes duplicados)', async () => {
      const promesa = firstValueFrom(http.post('https://servidor.cl/reports', { a: 1 }));
      control.expectOne('https://servidor.cl/reports').flush('caído', { status: 503, statusText: 'Unavailable' });
      await expect(promesa).rejects.toMatchObject({ estado: 503 });
      control.expectNone('https://servidor.cl/reports');
    });
  });
});
