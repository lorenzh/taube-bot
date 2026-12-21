import { expect, test } from './support/signed-in';

// The app bundle: `main.js` from the dev server, `main-<hash>.js` from a production build.
const APP_BUNDLE = /\/main(-[A-Z0-9]+)?\.js$/;
const DEVICE_SETTINGS_KEY = 'taube-bot.device.v1';

test.describe('intercepted requests', () => {
  // This scenario replaces responses before the app loads. Keep Playwright in control of those requests.
  test.use({ serviceWorkers: 'block' });
  test('§11.3: a stored English applies before the app renders', async ({ page }) => {
    const html = page.locator('html');
    await page.goto('/');
    await expect(html).toHaveAttribute('lang', 'de');
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [DEVICE_SETTINGS_KEY, JSON.stringify({ language: 'en' })],
    );

    // Hold back the app bundle: what the page shows now comes from index.html alone.
    await page.route(APP_BUNDLE, (route) => route.abort());
    await page.reload();

    await expect(html).toHaveAttribute('lang', 'en');
    await expect(page.locator('ta-root')).toBeEmpty();

    await page.unroute(APP_BUNDLE);
    await page.reload();

    await expect(page.getByRole('heading', { level: 2 })).toHaveText('Agents');
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByRole('heading', { level: 2 })).toHaveText('Settings');
    await expect(page.getByRole('button', { name: /^Language/ })).toContainText('English');
    await expect(page.getByRole('button', { name: /^Theme/ })).toContainText('System');
  });
});

test('§10.4, §11.3: choosing English switches the texts at once and stays after a reload', async ({
  page,
}) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Einstellungen');

  await page.getByRole('button', { name: /^Sprache/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('radio', { name: /^English/ })
    .click();

  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Settings');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.reload();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Settings');
});
