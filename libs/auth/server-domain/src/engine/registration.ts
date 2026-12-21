import { AUTH_ERROR } from '@taube-bot/auth/contracts';
import type { GenericEndpointContext } from 'better-auth';
import { APIError } from 'better-auth/api';
import { OWNER } from '../auth.constants';
import type { SetupTokens } from '../setup/setup-tokens';

const setupTokenInvalid = () =>
  new APIError('UNAUTHORIZED', {
    message: 'The setup token is missing, unknown, used or expired',
    code: AUTH_ERROR.setupTokenInvalid,
  });

/** The one user of Taube Bot (spec §1), created with the first passkey. */
async function ownerUser(ctx: GenericEndpointContext): Promise<{ id: string; name: string }> {
  const { internalAdapter } = ctx.context;
  const found = await internalAdapter.findUserByEmail(OWNER.email);
  const user =
    found?.user ?? (await internalAdapter.createUser({ ...OWNER }, { method: 'passkey' }));
  return { id: user.id, name: OWNER.name };
}

/**
 * Registration options of the passkey plugin (spec §11.4). A signed-in user adds
 * passkeys freely; Better Auth calls `resolveUser` only without a session, and then the
 * client must pass a valid setup token as `context`. After the first passkey no token
 * exists until `taube-bot-admin setup-token` issues one for recovery.
 */
export function registrationOptions(setupTokens: SetupTokens) {
  return {
    requireSession: false,
    resolveUser: async ({
      ctx,
      context,
    }: {
      ctx: GenericEndpointContext;
      context?: string | null | undefined;
    }) => {
      if (context == null || !setupTokens.isValid(context)) throw setupTokenInvalid();
      return ownerUser(ctx);
    },
    // Uses the token up only once the ceremony succeeded; a second ceremony with the same
    // token fails here, before its passkey is stored.
    afterVerification: ({ context }: { context?: string | null | undefined }) => {
      if (context != null && !setupTokens.use(context)) throw setupTokenInvalid();
    },
  };
}
