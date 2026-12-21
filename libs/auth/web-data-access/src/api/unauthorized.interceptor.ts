import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { SessionStore } from '../stores/session.store';

const UNAUTHORIZED = 401;

/**
 * A 401 on a request of a signed-in device means the server ended the session (signed out
 * elsewhere, passkey removed, 30 days without use): the app is signed out from then on
 * (spec §11.4). While nobody is signed in, a 401 is just a failed attempt.
 */
export const unauthorizedInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionStore);
  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        const ended = error instanceof HttpErrorResponse && error.status === UNAUTHORIZED;
        if (ended && session.status() === 'signed-in') session.expire();
      },
    }),
  );
};
