import { expect, signedOutTest as test } from './support/signed-in';

test('a chat link opens the original chat after passkey login', async ({ page }) => {
  await page.goto('/agents/taube');
  await expect(page).toHaveURL(/\/login$/);

  await page.getByRole('button', { name: 'Mit Passkey anmelden' }).click();

  await expect(page).toHaveURL(/\/agents\/taube$/);
  await expect(page.getByTestId('chat-title')).toHaveText('Taube');
});
