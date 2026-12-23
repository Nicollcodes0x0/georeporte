import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ErrorApi } from '../core/errores';
import { PREFERENCIAS, RED } from '../core/plugins';
import type { Report } from '../models/report.model';
import { crearPreferenciasEnMemoria, crearRedSimulada } from '../testing/simulados';

import { NetworkStatusService } from './network-status.service';
import { ReportApiService } from './report-api.service';
import { FILTROS_INICIALES, ReportsService, aplicarFiltros, combinar, normalizar } from './reports.service';

function reporte(parcial: Partial<Report>): Report {
  return {
    id: 'r1',
    titulo: 'Bache',
    descripcion: 'Bache en la calle',
    categoria: 'bache',
    prioridad: 'media',
    estado: 'pendiente',
    tieneFoto: false,
    creadoEn: '2026-12-20T10:00:00.000Z',
    actualizadoEn: '2026-12-20T10:00:00.000Z',
    sync: 'sincronizado',
    ...parcial,
  };
}

describe('Reglas de la lista de reportes', () => {
  it('busca sin importar tildes ni mayúsculas', () => {
    expect(normalizar('  Señalética DAÑADA ')).toBe('senaletica danada');
    const lista = [reporte({ id: 'a', titulo: 'Semáforo sin luz' }), reporte({ id: 'b', titulo: 'Bache' })];
    expect(aplicarFiltros(lista, { ...FILTROS_INICIALES, texto: 'semaforo' }).map((r) => r.id)).toEqual(['a']);
  });

  it('filtra por estado, categoría y prioridad alta', () => {
    const lista = [
      reporte({ id: 'a', estado: 'resuelto', prioridad: 'alta' }),
      reporte({ id: 'b', categoria: 'agua', prioridad: 'alta' }),
      reporte({ id: 'c' }),
    ];
    expect(aplicarFiltros(lista, { ...FILTROS_INICIALES, estado: 'resuelto' }).map((r) => r.id)).toEqual(['a']);
    expect(aplicarFiltros(lista, { ...FILTROS_INICIALES, categoria: 'agua' }).map((r) => r.id)).toEqual(['b']);
    expect(aplicarFiltros(lista, { ...FILTROS_INICIALES, soloAlta: true }).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('al combinar con la API conserva los cambios locales más recientes', () => {
    const local = reporte({
      id: 'local',
      remoteId: '1',
      estado: 'resuelto',
      actualizadoEn: '2026-12-22T00:00:00.000Z',
    });
    const remotoViejo = reporte({
      id: 'remoto-1',
      remoteId: '1',
      estado: 'pendiente',
      actualizadoEn: '2026-12-21T00:00:00.000Z',
    });
    const nuevo = reporte({ id: 'remoto-2', remoteId: '2', creadoEn: '2026-12-23T00:00:00.000Z' });
    const resultado = combinar([local], [remotoViejo, nuevo], new Set());
    expect(resultado.map((r) => r.id)).toEqual(['remoto-2', 'local']);
    expect(resultado[1].estado).toBe('resuelto');
  });

  it('no vuelve a mostrar reportes eliminados en el teléfono', () => {
    expect(combinar([], [reporte({ remoteId: '9' })], new Set(['9']))).toEqual([]);
  });
});

describe('ReportsService (offline-first)', () => {
  function configurar(conectado: boolean) {
    const red = crearRedSimulada(conectado);
    const preferencias = crearPreferenciasEnMemoria();
    const api = {
      listar: vi.fn(() =>
        of({ reportes: [reporte({ id: 'remoto-1', remoteId: '1', titulo: 'Desde la API' })], total: 1, hayMas: false }),
      ),
      crear: vi.fn(() => of('101')),
      actualizar: vi.fn(() => of(undefined)),
      cambiarEstado: vi.fn(() => of(undefined)),
      eliminar: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: RED, useValue: red },
        { provide: PREFERENCIAS, useValue: preferencias.plugin },
        { provide: ReportApiService, useValue: api },
      ],
    });
    return {
      servicio: TestBed.inject(ReportsService),
      redServicio: TestBed.inject(NetworkStatusService),
      red,
      api,
      preferencias,
    };
  }

  const borrador = {
    titulo: 'Luminaria apagada',
    descripcion: 'Poste sin luz en el pasaje',
    categoria: 'luminaria' as const,
    prioridad: 'media' as const,
  };

  it('muestra primero la caché y luego combina con la API', async () => {
    const { servicio, redServicio, preferencias } = configurar(true);
    preferencias.datos.set('georeporte.reportes', JSON.stringify([reporte({ id: 'cache', titulo: 'Desde la caché' })]));
    await redServicio.iniciar();
    await servicio.iniciar();
    expect(servicio.reportes().map((r) => r.titulo)).toEqual(['Desde la caché', 'Desde la API']);
    expect(servicio.ultimaSync()).not.toBeNull();
  });

  it('sin conexión guarda el reporte en la cola y lo envía al volver internet', async () => {
    const { servicio, redServicio, red, api } = configurar(false);
    await redServicio.iniciar();
    await servicio.iniciar();
    const creado = await servicio.crear(borrador);
    expect(api.crear).not.toHaveBeenCalled();
    expect(servicio.pendientes()).toBe(1);
    expect(servicio.buscarPorId(creado.id)?.sync).toBe('pendiente');

    red.emitir(true);
    await vi.waitFor(() => expect(servicio.pendientes()).toBe(0), { timeout: 4000 });
    expect(api.crear).toHaveBeenCalledTimes(1);
    expect(servicio.buscarPorId(creado.id)).toMatchObject({ remoteId: '101', sync: 'sincronizado' });
  });

  it('no duplica operaciones: editar antes de sincronizar actualiza el mismo POST', async () => {
    const { servicio, redServicio } = configurar(false);
    await redServicio.iniciar();
    await servicio.iniciar();
    const creado = await servicio.crear(borrador);
    await servicio.cambiarEstado(creado.id, 'revision');
    await servicio.actualizar(creado.id, { ...borrador, titulo: 'Luminaria apagada (2 postes)' });
    expect(servicio.cola().map((op) => op.tipo)).toEqual(['crear']);
  });

  it('mantiene la cola ante un fallo transitorio del servidor', async () => {
    const { servicio, redServicio, api } = configurar(true);
    api.crear.mockReturnValueOnce(throwError(() => new ErrorApi('caído', 503)));
    await redServicio.iniciar();
    await servicio.iniciar();
    await servicio.crear(borrador);
    await vi.waitFor(() => expect(servicio.sincronizando()).toBe(false));
    expect(servicio.pendientes()).toBe(1);
    expect(servicio.cola()[0].intentos).toBe(1);
  });

  it('reintenta sola la cola después de un fallo temporal', async () => {
    const { servicio, redServicio, api } = configurar(true);
    api.crear.mockReturnValueOnce(throwError(() => new ErrorApi('tiempo agotado', 408)));
    await redServicio.iniciar();
    await servicio.iniciar();
    await servicio.crear(borrador);
    await vi.waitFor(() => expect(servicio.pendientes()).toBe(0), { timeout: 5000 });
    expect(api.crear).toHaveBeenCalledTimes(2);
  });

  it('al eliminar un reporte del servidor encola el DELETE y lo recuerda', async () => {
    const { servicio, redServicio, api, preferencias } = configurar(true);
    await redServicio.iniciar();
    await servicio.iniciar();
    const remoto = servicio.reportes()[0];
    await servicio.eliminar(remoto.id);
    await vi.waitFor(() => expect(api.eliminar).toHaveBeenCalledWith('1'));
    expect(servicio.reportes()).toHaveLength(0);
    expect(preferencias.datos.get('georeporte.eliminados')).toBe('["1"]');
  });
});
