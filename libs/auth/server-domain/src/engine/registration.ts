import { AUTH_ERROR } from '@taube-bot/auth/contracts';
import type { GenericEndpointContext } from 'better-auth';
import { APIError } from 'better-auth/api';
import type { SetupTokens } from '../setup/setup-tokens';
import { rememberStoredCredential } from './stored-credential';
import { hiddenSetupTokenDigest } from './verifications';

const setupTokenInvalid = () =>
  new APIError('UNAUTHORIZED', {
    message: 'The setup token is missing, unknown, used or expired',
    code: AUTH_ERROR.setupTokenInvalid,
  });

type Context = string | null | undefined;

export interface RegistrationDeps {
  readonly setupTokens: SetupTokens;
  /** The one user of Taube Bot (spec §1), created with the first passkey. */
  readonly owner: () => { id: string; name: string };
}

/** The setup token comes back as the digest `verificationCreateHook` stored. */
function useSetupToken(setupTokens: SetupTokens, context: Context) {
  if (context == null) return;
  const digest = hiddenSetupTokenDigest(context);
  if (digest === undefined || !setupTokens.useDigest(digest)) throw setupTokenInvalid();
}

/**
 * Registration options of the passkey plugin (spec §11.4). A signed-in user adds
 * passkeys freely; Better Auth calls `resolveUser` only without a session, and then the
 * client must pass a valid setup token as `context`. After the first passkey no token
 * exists until `taube-bot-admin setup-token` issues one for recovery.
 */
export function registrationOptions({ setupTokens, owner }: RegistrationDeps) {
  return {
    requireSession: false,
    resolveUser: async ({ context }: { context?: Context }) => {
      if (context == null || !setupTokens.isValid(context)) throw setupTokenInvalid();
      return owner();
    },
    // Uses the token up only once the ceremony succeeded; a second ceremony with the same
    // token fails here, before its passkey is stored.
    afterVerification: ({
      ctx,
      verification,
      context,
    }: {
      ctx: GenericEndpointContext;
      verification: { registrationInfo?: { credential: { id: string } } | undefined };
      context?: Context;
    }) => {
      useSetupToken(setupTokens, context);
      const credentialId = verification.registrationInfo?.credential.id;
      if (credentialId !== undefined) rememberStoredCredential(ctx, credentialId);
    },
  };
}
