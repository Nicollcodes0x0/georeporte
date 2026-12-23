import { TestBed } from '@angular/core/testing';

import { ErrorPeriferico } from '../core/errores';
import { CAMARA, ES_NATIVO, GEOLOCALIZACION, VIBRACION } from '../core/plugins';
import { crearCamaraSimulada, crearGpsSimulado, crearVibracionSimulada } from '../testing/simulados';

import { OPCIONES_CAMARA, OPCIONES_GPS, PeripheralsService, escalar, pesoKb } from './peripherals.service';

describe('PeripheralsService (cámara, GPS y vibración)', () => {
  function configurar(permisoCamara = 'granted', permisoGps = 'granted') {
    const camara = crearCamaraSimulada(permisoCamara);
    const gps = crearGpsSimulado(permisoGps);
    const vibracion = crearVibracionSimulada();
    TestBed.configureTestingModule({
      providers: [
        { provide: CAMARA, useValue: camara },
        { provide: GEOLOCALIZACION, useValue: gps },
        { provide: VIBRACION, useValue: vibracion },
        { provide: ES_NATIVO, useValue: true },
      ],
    });
    return { servicio: TestBed.inject(PeripheralsService), camara, gps, vibracion };
  }

  it('calcula el tamaño final manteniendo la proporción', () => {
    expect(escalar(4000, 3000, 1024)).toEqual({ ancho: 1024, alto: 768 });
    expect(escalar(800, 600, 1024)).toEqual({ ancho: 800, alto: 600 });
    expect(pesoKb('data:image/jpeg;base64,' + 'A'.repeat(4096))).toBe(3);
  });

  it('pide la foto con calidad y tamaño máximo controlados', async () => {
    const { servicio, camara } = configurar();
    const foto = await servicio.tomarFoto('camara');
    expect(camara.getPhoto).toHaveBeenCalledWith(expect.objectContaining(OPCIONES_CAMARA));
    expect(foto.miniatura).toMatch(/^data:image/);
  });

  it('sigue el flujo checkPermissions → requestPermissions cuando el permiso no se ha pedido', async () => {
    const { servicio, camara } = configurar('prompt');
    await servicio.tomarFoto('camara');
    expect(camara.checkPermissions).toHaveBeenCalled();
    expect(camara.requestPermissions).toHaveBeenCalledWith({ permissions: ['camera'] });
    expect(servicio.permisoCamara()).toBe('concedido');
  });

  it('con el permiso de cámara denegado avisa sin abrir la cámara', async () => {
    const { servicio, camara } = configurar('denied');
    await expect(servicio.tomarFoto('camara')).rejects.toMatchObject({ motivo: 'permiso-denegado' });
    expect(camara.getPhoto).not.toHaveBeenCalled();
  });

  it('elegir desde la galería no exige el permiso de cámara', async () => {
    const { servicio, camara } = configurar('denied');
    await servicio.tomarFoto('galeria');
    expect(camara.getPhoto).toHaveBeenCalledWith(expect.objectContaining({ source: 'PHOTOS' }));
  });

  it('cancelar la cámara no se trata como error grave', async () => {
    const { servicio, camara } = configurar();
    camara.getPhoto.mockRejectedValueOnce(new Error('User cancelled photos app'));
    await expect(servicio.tomarFoto('camara')).rejects.toMatchObject({ motivo: 'cancelado' });
  });

  it('obtiene la ubicación con alta precisión y tiempo máximo', async () => {
    const { servicio, gps } = configurar();
    await expect(servicio.obtenerUbicacion()).resolves.toEqual({ latitud: -33.4378, longitud: -70.6505, precision: 9 });
    expect(gps.getCurrentPosition).toHaveBeenCalledWith(OPCIONES_GPS);
  });

  it('si la alta precisión se agota, reintenta con precisión normal', async () => {
    const { servicio, gps } = configurar();
    gps.getCurrentPosition.mockRejectedValueOnce({ code: 3, message: 'Timeout expired' });
    await servicio.obtenerUbicacion();
    expect(gps.getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(gps.getCurrentPosition).toHaveBeenLastCalledWith(expect.objectContaining({ enableHighAccuracy: false }));
  });

  it('con el permiso de ubicación denegado entrega un mensaje amigable', async () => {
    const { servicio } = configurar('granted', 'denied');
    const error = await servicio.obtenerUbicacion().catch((e) => e);
    expect(error).toBeInstanceOf(ErrorPeriferico);
    expect(error.message).toContain('buscar la dirección');
  });

  it('vibra al confirmar y no falla si el dispositivo no vibra', async () => {
    const { servicio, vibracion } = configurar();
    await servicio.confirmarConVibracion();
    expect(vibracion.notification).toHaveBeenCalled();
    vibracion.impact.mockRejectedValueOnce(new Error('sin motor'));
    await expect(servicio.confirmarConVibracion('impacto')).resolves.toBeUndefined();
  });
});
