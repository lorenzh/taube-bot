import { provideSpartanHlm } from '@taube-bot/shared/helm/utils/overlay';
import type { CanDeactivateFn, Route } from '@angular/router';

// A signed-out device must always be able to leave a private editor.
const leaveEditor: CanDeactivateFn<{ canDeactivate(): boolean }> = (page, _route, _state, next) =>
  next.url === '/login' || page.canDeactivate();

function editor(path: string, field: 'instruction' | 'setupScript'): Route {
  return {
    path: 'agents/:id/settings/' + path,
    data: { ownHeader: true, field },
    canDeactivate: [leaveEditor],
    loadComponent: () => import('../pages/agent-file.page'),
  };
}

/** The agent list, individual chats and their settings load on demand. */
export const chatRoutes: Route[] = [
  { path: '', loadComponent: () => import('../pages/agent-list.page') },
  {
    path: 'create-agent',
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../pages/agent-create.page'),
  },
  {
    path: 'memory/settings',
    data: { ownHeader: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../memory/settings'),
  },
  ...['skills', 'agents/:id/skills'].map((path) => ({
    path,
    data: { ownHeader: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../skills/manager'),
  })),
  {
    path: 'memory',
    data: { ownHeader: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../memory/manager'),
  },
  {
    path: 'agents/:id/memory',
    data: { ownHeader: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../memory/manager'),
  },
  {
    path: 'agents/:id/context',
    data: { ownHeader: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../memory/inspector'),
  },
  {
    path: 'agents/:id/summaries',
    data: { ownHeader: true, archive: true },
    providers: [provideSpartanHlm()],
    loadComponent: () => import('../memory/inspector'),
  },
  editor('instructions', 'instruction'),
  editor('setup', 'setupScript'),
  {
    path: 'agents/:id/settings',
    canDeactivate: [leaveEditor],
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
