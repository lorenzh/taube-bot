import {
  effect,
  type EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { Router } from '@angular/router';
import { SessionStore } from '@taube-bot/auth/web-data-access';

/**
 * Sends the app to the login when a signed-in device loses its session: it signed itself
 * out, another device did, or the server ended it. The first check at start is no loss.
 */
export function provideSignedOutRedirect(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const session = inject(SessionStore);
    const router = inject(Router);
    let wasSignedIn = false;
    effect(() => {
      const signedIn = session.status() === 'signed-in';
      if (wasSignedIn && !signedIn) void router.navigateByUrl('/login');
      wasSignedIn = signedIn;
    });
  });
}
