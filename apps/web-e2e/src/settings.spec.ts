import { expect, test } from '@playwright/test';

// The app bundle: `main.js` from the dev server, `main-<hash>.js` from a production build.
const APP_BUNDLE = /\/main(-[A-Z0-9]+)?\.js$/;

test('§11.3: design "Dunkel" stays after a reload and applies before the app renders', async ({
  page,
}) => {
  const html = page.locator('html');
  await page.goto('/settings');
  await expect(html).not.toHaveClass(/\bdark\b/);

  await page.getByRole('button', { name: /^Design/ }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Dunkel/ })
    .click();

  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Design/ })).toContainText('Dunkel');
  await expect(html).toHaveClass(/\bdark\b/);

  // Hold back the app bundle: what the page shows now comes from index.html alone.
  await page.route(APP_BUNDLE, (route) => route.abort());
  await page.reload();

  await expect(html).toHaveClass(/\bdark\b/);
  await expect(page.locator('ta-root')).toBeEmpty();
});
