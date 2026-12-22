import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import type { Route } from '@angular/router';

/** The agent list, individual chats and their settings load on demand. */
export const chatRoutes: Route[] = [
  { path: '', loadComponent: () => import('../pages/agent-list.page') },
  {
    path: 'create-agent',
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../pages/agent-create.page'),
  },
  {
    path: 'agents/:id/settings',
    data: { ownHeader: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../pages/agent-settings.page'),
  },
  {
    path: 'agents/:id',
    providers: [provideSpartanHlm()],
    data: { ownHeader: true },
    loadComponent: () => import('../pages/chat.page'),
  },
];
