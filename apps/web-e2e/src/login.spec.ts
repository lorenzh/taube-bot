import { issueSetupToken } from './support/e2e-owner';
import { expect, signedOutTest as test } from './support/signed-in';
import { addAuthenticator, removeAuthenticator, setUserVerified } from './support/webauthn';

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

test('§11.4: a new setup token registers a passkey on a device that was locked out', async ({
  page,
  authenticator,
}) => {
  // A device without the owner's passkey, with a token the operator issued on the server.
  await removeAuthenticator(authenticator);
  await addAuthenticator(page);
  await page.goto('/login');

  await page.getByRole('link', { name: 'Setup-Token eingeben' }).click();
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByLabel('Einrichtungs-Token').fill(issueSetupToken());
  await page.getByLabel('Name des Passkeys').fill('Ersatzgerät');
  await page.getByRole('button', { name: 'Passkey anlegen' }).click();

  await expect(page).toHaveURL(/\/settings$/);
  // The logins belong to the area "Server" of the settings.
  await page.getByRole('tab', { name: 'Server' }).click();
  await expect(page.getByTestId('passkey-name')).toHaveText(['Pixel 7', 'Ersatzgerät']);
  // Leaves the owner with the one passkey the other tests expect. Removing the passkey this
  // device signed in with ends its session (spec §11.4).
  await page.getByTestId('passkey').nth(1).getByTestId('remove').click();
  await page.getByTestId('confirm-remove').click();
  await expect(page).toHaveURL(/\/login$/);
});

test('§11.4: a setup token that is not valid registers nothing', async ({ page }) => {
  await page.goto('/setup');

  await page.getByLabel('Einrichtungs-Token').fill('not-a-token');
  await page.getByRole('button', { name: 'Passkey anlegen' }).click();

  await expect(page.getByTestId('failure')).toHaveText(
    'Der Einrichtungs-Token ist ungültig oder abgelaufen.',
  );
  await expect(page).toHaveURL(/\/setup$/);
});

test('§11.4: a pasted name or token over the limit is refused with a hint, not cut', async ({
  page,
}) => {
  await page.goto('/setup');
  const token = page.getByLabel('Einrichtungs-Token');
  const name = page.getByLabel('Name des Passkeys');
  const submit = page.getByRole('button', { name: 'Passkey anlegen' });

  // `insertText` is a real paste-like insert; Chrome cuts it at a `maxlength`.
  await token.focus();
  await page.keyboard.insertText('t'.repeat(129));
  await name.fill('');
  await name.focus();
  await page.keyboard.insertText('n'.repeat(65));

  await expect(token).toHaveValue('t'.repeat(129));
  await expect(name).toHaveValue('n'.repeat(65));
  await expect(page.getByTestId('token-too-long')).toContainText('128');
  await expect(page.getByTestId('name-too-long')).toContainText('64');
  await expect(submit).toBeDisabled();

  await token.fill('token-1');
  await name.fill('Handy');
  await expect(page.getByTestId('token-too-long')).toBeHidden();
  await expect(page.getByTestId('name-too-long')).toBeHidden();
  await expect(submit).toBeEnabled();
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
