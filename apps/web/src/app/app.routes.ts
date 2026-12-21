import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'map' },
  {
    path: 'map',
    loadComponent: () =>
      import('./features/map/map-page.component').then((m) => m.MapPageComponent),
  },
  {
    path: 'raid/:scene',
    loadComponent: () =>
      import('./features/raid/raid-page.component').then((m) => m.RaidPageComponent),
  },
  { path: '**', redirectTo: 'map' },
];
