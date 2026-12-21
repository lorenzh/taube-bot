import { Route } from '@angular/router';
import { authRoutes, signedInGuard } from '@taube-bot/auth/web-feature';

export const appRoutes: Route[] = [
  // Login and setup need no session (spec §11.4); everything else does.
  ...authRoutes,
  {
    path: '',
    canActivate: [signedInGuard],
    children: [
      { path: 'settings', loadChildren: () => import('./settings.routes') },
      { path: 'vault', loadChildren: () => import('./vault.routes') },
      { path: 'audit', loadChildren: () => import('./vault.routes').then((m) => m.auditRoutes) },
      // Last: its children match the start page and `agents/:id`.
      { path: '', loadChildren: () => import('./chat.routes') },
    ],
  },
  { path: '**', redirectTo: '' },
];
