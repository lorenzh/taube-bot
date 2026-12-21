import type { SecurityEvent } from '@taube-bot/auth/contracts';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { CLIENT_ADDRESS_HEADER } from '../auth.constants';
import type { Passkeys } from '../passkeys/passkeys';
import type { SecurityLog } from '../security-log/security-log';
import { ceremonyCredentialId } from './credential';

/** Ceremony endpoints of the passkey plugin and the events they log (spec §11.4). */
const CEREMONY_EVENTS: Readonly<Record<string, { ok?: SecurityEvent; failed: SecurityEvent }>> = {
  '/passkey/verify-authentication': { ok: 'login', failed: 'login-failed' },
  '/passkey/generate-register-options': { failed: 'registration-failed' },
  '/passkey/verify-registration': { ok: 'passkey-added', failed: 'registration-failed' },
};

/** Writes login, failed attempts and new passkeys to the security log. */
export function securityLogHook({
  securityLog,
  passkeys,
}: {
  securityLog: SecurityLog;
  passkeys: Passkeys;
}) {
  return createAuthMiddleware(async (ctx) => {
    const events = CEREMONY_EVENTS[ctx.path];
    if (events === undefined) return;
    const event = isAPIError(ctx.context.returned) ? events.failed : events.ok;
    if (event === undefined) return;
    const credentialId = ceremonyCredentialId(ctx.body);
    securityLog.record(event, {
      ipAddress: ctx.headers?.get(CLIENT_ADDRESS_HEADER) ?? null,
      passkeyName:
        credentialId === undefined
          ? null
          : (passkeys.findByCredentialId(credentialId)?.name ?? null),
    });
  });
}
