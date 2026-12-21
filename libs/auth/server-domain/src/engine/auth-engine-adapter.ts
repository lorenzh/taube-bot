import type { createBetterAuth } from './auth-engine';

/** The signed-in session of a request. */
export interface AuthenticatedSession {
  readonly userId: string;
  readonly sessionId: string;
  /** `Set-Cookie` values of a sliding refresh, for the response. */
  readonly setCookies: readonly string[];
}

/** What the routes need from Better Auth, without its types. */
export interface AuthEngine {
  /** Answers a request below `/api/auth` that no own route took. */
  handle(request: Request): Promise<Response>;
  /** The session of the request's cookie, refreshed when due; `null` without one. */
  session(headers: Headers): Promise<AuthenticatedSession | null>;
}

export function toAuthEngine(auth: ReturnType<typeof createBetterAuth>): AuthEngine {
  return {
    handle: (request) => auth.handler(request),
    async session(headers) {
      const { headers: responseHeaders, response } = await auth.api.getSession({
        headers,
        returnHeaders: true,
      });
      if (response === null) return null;
      return {
        userId: response.user.id,
        sessionId: response.session.id,
        setCookies: responseHeaders.getSetCookie(),
      };
    },
  };
}
