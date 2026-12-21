import type { Route } from '@angular/router';

/** The agent list at the start and the chat of one agent (spec §11.1); both load on demand. */
export const chatRoutes: Route[] = [
  { path: '', loadComponent: () => import('../pages/agent-list.page') },
  { path: 'agents/:id', loadComponent: () => import('../pages/chat.page') },
];
