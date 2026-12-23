import type { Routes } from '@angular/router';

/**
 * Rutas de GeoReporte. Todas las páginas usan lazy loading (loadComponent):
 * el código de cada vista se descarga solo cuando se visita por primera vez.
 */
export const routes: Routes = [
  {
    path: 'tabs',
    loadComponent: () => import('./pages/tabs/tabs.page').then((m) => m.TabsPage),
    children: [
      { path: 'reportes', loadComponent: () => import('./pages/reportes/reportes.page').then((m) => m.ReportesPage) },
      {
        path: 'nuevo',
        loadComponent: () => import('./pages/formulario/formulario.page').then((m) => m.FormularioPage),
      },
      { path: 'resumen', loadComponent: () => import('./pages/resumen/resumen.page').then((m) => m.ResumenPage) },
      { path: '', redirectTo: 'reportes', pathMatch: 'full' },
    ],
  },
  // Ruta con parámetro hacia el detalle: /reporte/:id
  { path: 'reporte/:id', loadComponent: () => import('./pages/detalle/detalle.page').then((m) => m.DetallePage) },
  {
    path: 'reporte/:id/editar',
    loadComponent: () => import('./pages/formulario/formulario.page').then((m) => m.FormularioPage),
  },
  { path: 'estado', loadComponent: () => import('./pages/estado/estado.page').then((m) => m.EstadoPage) },
  { path: '', redirectTo: 'tabs/reportes', pathMatch: 'full' },
  { path: '**', redirectTo: 'tabs/reportes' },
];
