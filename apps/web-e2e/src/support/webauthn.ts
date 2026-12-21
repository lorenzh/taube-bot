import type { CDPSession, Page } from '@playwright/test';

/** A passkey as the virtual authenticator exports it (`WebAuthn.getCredentials`). */
export interface VirtualCredential {
  readonly credentialId: string;
  readonly isResidentCredential: boolean;
  readonly rpId: string;
  /** Base64 PKCS#8 private key. */
  readonly privateKey: string;
  readonly userHandle?: string;
  readonly signCount: number;
}

export interface VirtualAuthenticator {
  readonly cdp: CDPSession;
  readonly id: string;
}

// An internal authenticator that holds discoverable passkeys and verifies the user at once,
// like a phone with a fingerprint sensor: the sign-in needs no username (spec §11.4).
const AUTHENTICATOR_OPTIONS = {
  protocol: 'ctap2',
  transport: 'internal',
  hasResidentKey: true,
  hasUserVerification: true,
  isUserVerified: true,
  automaticPresenceSimulation: true,
} as const;

/** Adds a virtual WebAuthn authenticator to the page (Chrome DevTools Protocol). */
export async function addAuthenticator(page: Page): Promise<VirtualAuthenticator> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: AUTHENTICATOR_OPTIONS,
  });
  return { cdp, id: authenticatorId };
}

export async function removeAuthenticator({ cdp, id }: VirtualAuthenticator): Promise<void> {
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: id });
}

export async function exportCredentials({ cdp, id }: VirtualAuthenticator) {
  const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId: id });
  return credentials;
}

const UINT32 = 2 ** 32;

/**
 * Puts a passkey on an authenticator. The server refuses a sign-in whose counter does not
 * exceed the one it stored, and every authenticator starts from the counter it is given, so
 * the counter follows the clock: each import starts above everything an earlier one signed.
 */
export async function importCredential(
  { cdp, id }: VirtualAuthenticator,
  credential: VirtualCredential,
): Promise<void> {
  const signCount = Date.now() % UINT32;
  await cdp.send('WebAuthn.addCredential', {
    authenticatorId: id,
    credential: { ...credential, signCount },
  });
}

/** What the authenticator answers next: with or without a verified user (PIN or fingerprint). */
export async function setUserVerified(
  { cdp, id }: VirtualAuthenticator,
  isUserVerified: boolean,
): Promise<void> {
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId: id, isUserVerified });
}
