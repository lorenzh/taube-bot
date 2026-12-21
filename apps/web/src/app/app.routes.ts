import { Route } from '@angular/router';

// Placeholders until the agent list and chat (T42) and the settings (T83) exist.
export const appRoutes: Route[] = [
  { path: '', loadComponent: () => import('./pages/agent-list.page') },
  { path: 'agents/:id', loadComponent: () => import('./pages/chat.page') },
  { path: 'settings', loadComponent: () => import('./pages/settings.page') },
  { path: '**', redirectTo: '' },
];
