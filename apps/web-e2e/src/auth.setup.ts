import { expect, test } from '@playwright/test';
import { issueSetupToken, saveOwnerCredential } from './support/e2e-owner';
import { addAuthenticator, exportCredentials } from './support/webauthn';

// Runs once before the other specs, on the phone viewport: the first owner registers with
// the setup token, as on a fresh install (spec §11.4). The passkey is kept for the other tests.
test('§11.4: the first owner registers a passkey with the setup token', async ({ page }) => {
  const authenticator = await addAuthenticator(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/(?:setup|login)$/);
  // A server that stays up between local runs has its owner already; its passkey was kept.
  test.skip(page.url().endsWith('/login'), 'the server already has an owner from an earlier run');
  await expect(page).toHaveURL(/\/setup$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Einrichtung' })).toBeVisible();

  await page.getByLabel('Einrichtungs-Token').fill(issueSetupToken());
  await page.getByLabel('Name des Passkeys').fill('Pixel 7');
  await page.getByRole('button', { name: 'Passkey anlegen' }).click();

  await expect(page).toHaveURL(/\/settings$/);
  // The logins belong to the area "Server" of the settings.
  await page.getByRole('tab', { name: 'Server' }).click();
  await expect(page.getByTestId('passkey-name')).toHaveText('Pixel 7');
  const [credential] = await exportCredentials(authenticator);
  expect(credential).toBeDefined();
  if (credential) saveOwnerCredential(credential as never);
});
