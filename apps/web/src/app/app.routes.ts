import { Route } from '@angular/router';
import { authRoutes, signedInGuard } from '@taube-bot/auth/web-feature';

export const appRoutes: Route[] = [
  // Login and setup need no session (spec §11.4); everything else does.
  ...authRoutes,
  {
    path: '',
    canActivate: [signedInGuard],
    children: [
      {
        path: 'search',
        loadComponent: () => import('@taube-bot/search/web-feature').then((m) => m.SearchPage),
      },
      { path: 'settings', loadChildren: () => import('./settings.routes') },
      { path: 'logins', loadChildren: () => import('./logins.routes') },
      { path: 'routines', loadChildren: () => import('./routines.routes') },
      { path: 'vault', loadChildren: () => import('./vault.routes') },
      { path: 'audit', loadChildren: () => import('./vault.routes').then((m) => m.auditRoutes) },
      // Keep the agent list, creation form and individual chats last.
      { path: '', loadChildren: () => import('./chat.routes') },
    ],
  },
  { path: '**', redirectTo: '' },
];
