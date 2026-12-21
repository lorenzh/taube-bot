import { expect, test } from './support/signed-in';

test('§11.3: device settings forward a pending install offer once', async ({ page }) => {
  await page.goto('/');
  const logo = page.locator('h1 a img');
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(192);
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        document.body.dataset['prompted'] = 'yes';
        return { outcome: 'accepted', platform: 'web' };
      },
      userChoice: Promise.resolve({ outcome: 'accepted', platform: 'web' }),
    });
    window.dispatchEvent(event);
  });
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  const install = page.getByRole('button', { name: 'App installieren' });
  await install.click();
  await expect(page.locator('body')).toHaveAttribute('data-prompted', 'yes');
  await expect(install).toHaveCount(0);
});
