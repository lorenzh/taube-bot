import { Route } from '@angular/router';
import { authRoutes, signedInGuard } from '@taube-bot/auth/web-feature';

// Placeholders until the agent list and chat (T42) and the settings (T83) exist.
export const appRoutes: Route[] = [
  // Login and setup need no session (spec §11.4); everything else does.
  ...authRoutes,
  {
    path: '',
    canActivate: [signedInGuard],
    children: [
      { path: '', loadComponent: () => import('./pages/agent-list.page') },
      { path: 'agents/:id', loadComponent: () => import('./pages/chat.page') },
      { path: 'settings', loadComponent: () => import('./pages/settings.page') },
    ],
  },
  { path: '**', redirectTo: '' },
];
