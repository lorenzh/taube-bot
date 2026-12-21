import { expect, test } from './support/signed-in';
import { addAuthenticator, removeAuthenticator } from './support/webauthn';

test('§11.4: the only passkey is recommended a partner and cannot be removed', async ({ page }) => {
  await page.goto('/settings?area=server');

  await expect(page.getByTestId('passkey')).toHaveCount(1);
  await expect(page.getByTestId('recommend-second')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entfernen' })).toBeHidden();
  await expect(page.getByText('Der letzte Passkey lässt sich nicht entfernen.')).toBeVisible();
});

test('§11.4: adds a second passkey, renames it and removes it again', async ({
  page,
  authenticator,
}) => {
  await page.goto('/settings?area=server');
  // A second device: the first authenticator already holds a passkey for the app, so it cannot
  // register another one.
  await removeAuthenticator(authenticator);
  await addAuthenticator(page);

  await page.getByLabel('Name des neuen Passkeys').fill('Laptop');
  await page.getByRole('button', { name: 'Passkey hinzufügen' }).click();
  await expect(page.getByTestId('passkey-name')).toHaveText(['Pixel 7', 'Laptop']);
  await expect(page.getByTestId('recommend-second')).toBeHidden();

  const laptop = page.getByTestId('passkey').nth(1);
  await laptop.getByRole('button', { name: 'Umbenennen' }).click();
  await laptop.getByTestId('rename-input').fill('Arbeitslaptop');
  await laptop.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByTestId('passkey-name')).toHaveText(['Pixel 7', 'Arbeitslaptop']);

  const renamed = page.getByTestId('passkey').nth(1);
  await renamed.getByTestId('remove').click();
  await renamed.getByTestId('confirm-remove').click();
  await expect(page.getByTestId('passkey-name')).toHaveText(['Pixel 7']);
});
