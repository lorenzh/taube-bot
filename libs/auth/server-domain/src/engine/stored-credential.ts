import type { GenericEndpointContext } from 'better-auth';
import { ceremonyCredentialId } from './credential';

const VERIFY_REGISTRATION = '/passkey/verify-registration';

/** Per request: the credential ID that a registration verified and stored. */
const storedCredentials = new WeakMap<Request, string>();

interface CeremonyContext {
  readonly path?: string;
  readonly request?: Request | undefined;
  readonly body?: unknown;
}

/** Called once the attestation is verified; Better Auth stores this credential next. */
export function rememberStoredCredential(ctx: GenericEndpointContext, credentialId: string) {
  if (ctx.request !== undefined) storedCredentials.set(ctx.request, credentialId);
}

/**
 * The passkey a ceremony request used. A registration's body names any ID the client
 * likes, so it counts only what Better Auth verified and stored. A login's body ID is the
 * passkey whose key verified the signature.
 */
export function ceremonyPasskeyId(ctx: CeremonyContext | null): string | undefined {
  if (ctx?.path !== VERIFY_REGISTRATION) return ceremonyCredentialId(ctx?.body);
  return ctx.request === undefined ? undefined : storedCredentials.get(ctx.request);
}
