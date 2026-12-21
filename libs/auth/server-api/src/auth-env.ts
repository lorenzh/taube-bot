import type { AuthenticatedSession } from '@taube-bot/auth/server-domain';
import type { RequestIpSource } from '@taube-bot/platform/server-kit';

/** Hono environment of routes behind `requireSession`. */
export interface AuthEnv {
  Bindings: RequestIpSource;
  Variables: { authSession: AuthenticatedSession };
}
