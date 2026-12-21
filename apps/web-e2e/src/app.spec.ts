import { expect, test } from './support/signed-in';

test('shows the app and the agent list from the server', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Taube Bot');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Agents');
  await expect(page.getByTestId('agent-name').first()).toHaveText('Taube');
});
