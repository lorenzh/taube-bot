import { expect, signedOutTest as test } from './support/signed-in';
import { setUserVerified } from './support/webauthn';

test('§11.4: a signed-out device is sent to the login, which signs in with the passkey', async ({
  page,
}) => {
  await page.goto('/settings');

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Anmelden' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Einstellungen' })).toBeHidden();
  await page.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL(/\/$/);
});

test('§11.4: the setup page is closed once a passkey exists', async ({ page }) => {
  await page.goto('/setup');

  await expect(page).toHaveURL(/\/login$/);
});

test('§11.4: without PIN or fingerprint the passkey does not sign in', async ({
  page,
  authenticator,
}) => {
  await setUserVerified(authenticator, false);
  await page.goto('/login');

  await page.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

  await expect(page.getByRole('alert')).toContainText('Die Passkey-Abfrage wurde abgebrochen');
  await expect(page).toHaveURL(/\/login$/);
});

test('§10.4: the login shows in English when the device is set to English', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('taube-bot.device.v1', JSON.stringify({ language: 'en' })),
  );
  await page.goto('/login');

  await expect(page.getByRole('heading', { level: 2, name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with passkey' })).toBeVisible();
});
