import { AUTH_ERROR, type AuthErrorCode, type SetupStatus } from '@taube-bot/auth/contracts';
import type { AuthDomain } from '@taube-bot/auth/server-domain';
import { clientAddress } from '@taube-bot/platform/server-kit';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { AuthEnv } from './auth-env';
import { requireSession } from './require-session';

/** Entries of the security log one request returns. */
const SECURITY_LOG_LIMIT = 200;
const NO_CONTENT = 204;

const ERROR_STATUS: Readonly<Record<AuthErrorCode, ContentfulStatusCode>> = {
  [AUTH_ERROR.unauthenticated]: 401,
  [AUTH_ERROR.setupTokenInvalid]: 401,
  [AUTH_ERROR.lastPasskey]: 409,
  [AUTH_ERROR.passkeyNotFound]: 404,
  [AUTH_ERROR.deviceNotFound]: 404,
};

const failure = (c: Context, code: AuthErrorCode) => c.json({ code }, ERROR_STATUS[code]);

export interface OwnRoutesOptions {
  readonly auth: AuthDomain;
  readonly edgeSubnet: string | undefined;
}

/**
 * Auth routes of Taube Bot beside Better Auth's: setup status, devices and passkey
 * removal with the rules of spec §11.4, and the security log.
 */
export function createOwnRoutes({ auth, edgeSubnet }: OwnRoutesOptions): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>();
  const session = requireSession(auth.engine);
  app.get('/setup', (c) => c.json<SetupStatus>({ setupRequired: auth.isSetupRequired() }));
  app.get('/devices', session, (c) => {
    const { userId, sessionId } = c.var.authSession;
    return c.json(auth.devices.list(userId, sessionId));
  });
  app.delete('/devices/:id', session, (c) => {
    const result = auth.devices.signOut(c.var.authSession.userId, c.req.param('id'));
    return result.ok ? c.body(null, NO_CONTENT) : failure(c, result.code);
  });
  app.delete('/devices', session, (c) => {
    auth.devices.signOutAll(c.var.authSession.userId);
    return c.body(null, NO_CONTENT);
  });
  app.delete('/passkeys/:id', session, (c) => {
    const result = auth.passkeys.remove({
      userId: c.var.authSession.userId,
      passkeyId: c.req.param('id'),
      ipAddress: clientAddress(c, edgeSubnet),
    });
    return result.ok ? c.body(null, NO_CONTENT) : failure(c, result.code);
  });
  app.get('/security-log', session, (c) => c.json(auth.securityLog.latest(SECURITY_LOG_LIMIT)));
  return app;
}
