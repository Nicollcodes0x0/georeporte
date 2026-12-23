import { registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeEsCl from '@angular/common/locales/es-CL';
import { LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import {
  PreloadAllModules,
  RouteReuseStrategy,
  provideRouter,
  withComponentInputBinding,
  withPreloading,
} from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { defineCustomElements } from '@ionic/pwa-elements/loader';

import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import { apiInterceptor } from './app/core/http';

// Permite usar la cámara al probar la app en el navegador (ionic serve).
defineCustomElements(window);
// Fechas y números en español de Chile ("martes 22 de diciembre").
registerLocaleData(localeEsCl);

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideBrowserGlobalErrorListeners(),
    { provide: LOCALE_ID, useValue: 'es-CL' },
    provideIonicAngular({ mode: 'md' }),
    // Lazy loading: cada página se descarga solo cuando se visita; luego se precargan en segundo plano.
    provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding()),
    // Inyección de dependencias: HttpClient con el interceptor central de la app.
    provideHttpClient(withInterceptors([apiInterceptor])),
  ],
}).catch((error) => console.error('[GeoReporte][app] No se pudo iniciar', error));
