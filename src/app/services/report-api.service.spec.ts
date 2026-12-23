import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../environments/environment';
import { apiInterceptor } from '../core/http';
import type { Report } from '../models/report.model';

import { ReportApiService, aDto, desdeDto } from './report-api.service';

const URL = environment.api.reportes;

const reporte: Report = {
  id: 'local-1',
  remoteId: '7',
  titulo: 'Bache',
  descripcion: 'Bache grande en la esquina',
  categoria: 'bache',
  prioridad: 'alta',
  estado: 'revision',
  ubicacion: { latitud: -33.4, longitud: -70.6, precision: 8 },
  direccion: 'Merced 480, Santiago',
  clima: { temperatura: 24, descripcion: 'Despejado', icono: 'sunny-outline' },
  miniatura: 'data:image/jpeg;base64,AAA',
  tieneFoto: true,
  creadoEn: '2026-12-22T10:00:00.000Z',
  actualizadoEn: '2026-12-22T11:00:00.000Z',
  sync: 'pendiente',
};

describe('ReportApiService (API REST CRUD)', () => {
  let api: ReportApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([apiInterceptor])), provideHttpClientTesting()],
    });
    api = TestBed.inject(ReportApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('mapea el DTO de la API al modelo de la app y valida valores desconocidos', () => {
    const r = desdeDto({
      id: 3,
      titulo: 'X',
      descripcion: 'Y',
      categoria: 'ovni',
      prioridad: 'urgente',
      estado: 'raro',
      latitud: -33,
      longitud: -70,
    });
    expect(r.remoteId).toBe('3');
    expect(r.categoria).toBe('otro');
    expect(r.prioridad).toBe('media');
    expect(r.estado).toBe('pendiente');
    expect(r.ubicacion).toEqual({ latitud: -33, longitud: -70, precision: 0 });
    expect(r.sync).toBe('sincronizado');
  });

  it('adapta las publicaciones de JSONPlaceholder (title, body) al modelo de reporte', () => {
    const r = desdeDto({ id: 4, title: 'eum et est occaecati', body: 'ullam et saepe' });
    expect(r.titulo).toBe('Eum et est occaecati');
    expect(r.descripcion).toBe('ullam et saepe');
    expect(r.estado).toBe('revision');
    expect(r.remoteId).toBe('4');
  });

  it('envía solo la miniatura en el DTO, nunca la foto completa', () => {
    const dto = aDto(reporte);
    expect(dto.miniatura).toBe(reporte.miniatura);
    expect(dto).not.toHaveProperty('tieneFoto');
    expect(dto).not.toHaveProperty('sync');
    expect(dto.latitud).toBe(-33.4);
  });

  it('GET pagina con _page/_limit y lee el total de X-Total-Count', async () => {
    const promesa = firstValueFrom(api.listar(1, 2));
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('_page')).toBe('1');
    expect(req.request.params.get('_limit')).toBe('2');
    req.flush([{ id: 1, titulo: 'A', descripcion: 'a', categoria: 'bache', prioridad: 'alta', estado: 'pendiente' }], {
      headers: { 'X-Total-Count': '5' },
    });
    const pagina = await promesa;
    expect(pagina.total).toBe(5);
    expect(pagina.hayMas).toBe(true);
    expect(pagina.reportes[0].titulo).toBe('A');
  });

  it('POST crea y devuelve el id del servidor; PATCH cambia solo el estado; DELETE elimina', async () => {
    const creado = firstValueFrom(api.crear(reporte));
    const post = http.expectOne(URL);
    expect(post.request.method).toBe('POST');
    expect(post.request.headers.get('Content-Type')).toBe('application/json');
    post.flush({ id: 42 });
    await expect(creado).resolves.toBe('42');

    const estado = firstValueFrom(api.cambiarEstado('7', reporte));
    const patch = http.expectOne(`${URL}/7`);
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ estado: 'revision', actualizadoEn: reporte.actualizadoEn });
    patch.flush({});
    await estado;

    const borrado = firstValueFrom(api.eliminar('7'));
    const del = http.expectOne(`${URL}/7`);
    expect(del.request.method).toBe('DELETE');
    del.flush({});
    await borrado;
  });

  it('convierte un 404 en un mensaje claro', async () => {
    const promesa = firstValueFrom(api.obtener('99'));
    http.expectOne(`${URL}/99`).flush('no', { status: 404, statusText: 'Not Found' });
    await expect(promesa).rejects.toMatchObject({ estado: 404, message: 'El reporte ya no existe en el servidor' });
  });
});
