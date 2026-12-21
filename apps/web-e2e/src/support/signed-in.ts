import { expect, type Page, test as base } from '@playwright/test';
import { readOwnerCredential } from './e2e-owner';
import { addAuthenticator, importCredential, type VirtualAuthenticator } from './webauthn';

// Unique within the run; the start differs per run, so a server that stays up between runs
// does not see the same addresses inside one rate-limit window.
let nextClient = Math.floor(Math.random() * 200);

/**
 * Every test comes from its own client address. The server limits passkey requests to 20
 * per minute and client (spec §11.4); the e2e server trusts the loopback as its edge, so
 * `X-Forwarded-For` names the client, and one test's logins do not use up another's.
 */
async function useOwnClientAddress(page: Page): Promise<void> {
  nextClient += 1;
  const address = `198.51.100.${(nextClient % 250) + 1}`;
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address });
}

/** A phone or laptop of the owner: a virtual authenticator holding the owner's passkey. */
export async function addOwnerDevice(page: Page): Promise<VirtualAuthenticator> {
  await useOwnClientAddress(page);
  const authenticator = await addAuthenticator(page);
  await importCredential(authenticator, readOwnerCredential());
  return authenticator;
}

export async function signInWithPasskey(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Mit Passkey anmelden' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
}

interface Fixtures {
  /** The authenticator of the page, which holds the owner's passkey. */
  authenticator: VirtualAuthenticator;
  /**
   * What the browser said about a script or HTML that the Content Security Policy or Trusted
   * Types refused (spec §10.4). Every test fails when this is not empty at its end, so the app
   * runs clean under the policy; a test that provokes a refusal on purpose empties it itself.
   */
  violations: string[];
}

const POLICY_MESSAGE = /Content Security Policy|Trusted ?Type|TrustedHTML|TrustedScript/i;
const violationsOfPage = new WeakMap<Page, string[]>();

function watchPolicyViolations(page: Page): void {
  const found: string[] = [];
  violationsOfPage.set(page, found);
  page.on('console', (message) => {
    if (POLICY_MESSAGE.test(message.text())) {
      const { url, lineNumber } = message.location();
      found.push(`${message.text()} (${url}:${lineNumber})`);
    }
  });
  page.on('pageerror', (error) => {
    if (POLICY_MESSAGE.test(error.message)) found.push(error.message);
  });
}

const violationsOfThePage = [
  async ({ page }: { page: Page }, use: (found: string[]) => Promise<void>) => {
    const found = violationsOfPage.get(page) ?? [];
    await use(found);
    expect(found, 'the page broke its Content Security Policy').toEqual([]);
  },
  { auto: true },
] as const;

// `page` sets the authenticator up, and `authenticator` hands it to the test: a fixture cannot
// need `page` and be needed by it.
const authenticators = new WeakMap<Page, VirtualAuthenticator>();

const authenticatorOfPage = async (
  { page }: { page: Page },
  use: (authenticator: VirtualAuthenticator) => Promise<void>,
) => {
  const authenticator = authenticators.get(page);
  if (authenticator === undefined) throw new Error('the page has no authenticator');
  await use(authenticator);
};

/**
 * Playwright's `test` plus the owner's passkey on the page's authenticator, for specs of the
 * signed-out pages. The page is signed out.
 */
export const signedOutTest = base.extend<Fixtures>({
  page: async ({ page }, use) => {
    watchPolicyViolations(page);
    authenticators.set(page, await addOwnerDevice(page));
    await use(page);
  },
  authenticator: authenticatorOfPage,
  violations: violationsOfThePage,
});

/** `test` whose `page` is signed in with the owner's passkey (virtual authenticator). */
export const test = base.extend<Fixtures>({
  page: async ({ page }, use) => {
    watchPolicyViolations(page);
    authenticators.set(page, await addOwnerDevice(page));
    await signInWithPasskey(page);
    await use(page);
  },
  authenticator: authenticatorOfPage,
  violations: violationsOfThePage,
});

export { expect };
