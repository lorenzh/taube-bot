import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { SessionStore } from '@taube-bot/auth/web-data-access';

const LOGIN = '/login';
const SETUP = '/setup';
const HOME = '/';

/** Only signed-in devices pass; others go to the setup while no passkey exists, else to the login (spec §11.4). */
export const signedInGuard: CanActivateFn = async () => {
  const session = inject(SessionStore);
  const router = inject(Router);
  if (session.status() !== 'signed-in') await session.check();
  if (session.status() === 'signed-in') return true;
  await session.loadSetupStatus();
  return router.parseUrl(session.setupRequired() ? SETUP : LOGIN);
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
