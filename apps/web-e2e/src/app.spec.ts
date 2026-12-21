import { expect, test } from './support/signed-in';

test('shows the app and reaches the server', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Taube Bot');
  await expect(page.getByTestId('server-status')).toHaveText('Server: erreichbar');
});
