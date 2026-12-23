/** Error de comunicación con una API, con un mensaje comprensible para el usuario. */
export class ErrorApi extends Error {
  constructor(
    message: string,
    /** Código HTTP (0 = sin conexión, 408 = tiempo agotado, -1 = bloqueado por seguridad). */
    readonly estado: number,
  ) {
    super(message);
    this.name = 'ErrorApi';
  }

  /** Fallos transitorios que conviene reintentar: sin red, tiempo agotado, 429 y errores 5xx. */
  get esTransitorio(): boolean {
    return this.estado === 0 || this.estado === 408 || this.estado === 429 || this.estado >= 500;
  }
}

/** Error de periféricos (cámara, GPS) con mensaje para el usuario. */
export class ErrorPeriferico extends Error {
  constructor(
    message: string,
    readonly motivo: 'permiso-denegado' | 'no-disponible' | 'cancelado' | 'tiempo-agotado' | 'desconocido',
  ) {
    super(message);
    this.name = 'ErrorPeriferico';
  }
}
