import type { GenericEndpointContext, Session } from 'better-auth';
import { ceremonyCredentialId } from './credential';

/**
 * Stores on each new session the passkey that created it, so that removing the passkey
 * can end its sessions (spec §11.4). Sessions start only from a passkey ceremony.
 */
export async function linkSessionToPasskey(
  session: Session & Record<string, unknown>,
  ctx: GenericEndpointContext | null,
) {
  const credentialId = ceremonyCredentialId(ctx?.body);
  return credentialId === undefined
    ? undefined
    : { data: { ...session, passkeyCredentialId: credentialId } };
}
