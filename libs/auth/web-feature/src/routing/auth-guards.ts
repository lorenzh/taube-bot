import { inject } from '@angular/core';
import { type CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { SessionStore } from '@taube-bot/auth/web-data-access';
import { AGENT_ID_PATTERN } from '@taube-bot/shared/contracts';

const LOGIN = '/login';
const SETUP = '/setup';
const HOME = '/';
const CHAT_PREFIX = '/agents/';

class ChatLogin {
  constructor(readonly path: string) {}
}

/** Navigation info is transient and belongs only to the login opened by the guard. */
export function loginDestination(router: Router): string {
  const info = router.currentNavigation()?.extras.info;
  return info instanceof ChatLogin ? info.path : HOME;
}

/** Only signed-in devices pass; others go to the setup while no passkey exists, else to the login (spec §11.4). */
export const signedInGuard: CanActivateFn = async (_, state) => {
  const session = inject(SessionStore);
  const router = inject(Router);
  if (session.status() !== 'signed-in') await session.check();
  if (session.status() === 'signed-in') return true;
  await session.loadSetupStatus();
  if (session.setupRequired()) return router.parseUrl(SETUP);
  const login = router.parseUrl(LOGIN);
  return state.url.startsWith(CHAT_PREFIX) &&
    AGENT_ID_PATTERN.test(state.url.slice(CHAT_PREFIX.length))
    ? new RedirectCommand(login, { info: new ChatLogin(state.url) })
    : login;
};

/** The login page is for devices that are signed out and have a passkey to sign in with. */
export const loginGuard: CanActivateFn = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  if (session.status() !== 'signed-in') await session.check();
  if (session.status() === 'signed-in') return router.parseUrl(HOME);
  await session.loadSetupStatus();
  return session.setupRequired() ? router.parseUrl(SETUP) : true;
};

/**
 * The setup page serves the first owner and, with a fresh token from `taube-bot-admin setup-token`,
 * a recovery after the last passkey was lost; the server decides whether a token is valid
 * (spec §11.4). Only a signed-in device has no use for it.
 */
export const setupGuard: CanActivateFn = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  if (session.status() !== 'signed-in') await session.check();
  return session.status() === 'signed-in' ? router.parseUrl(HOME) : true;
};
