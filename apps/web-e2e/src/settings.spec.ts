import { type Locator } from '@playwright/test';
import { expect, test } from './support/signed-in';

// The app bundle: `main.js` from the dev server, `main-<hash>.js` from a production build.
const APP_BUNDLE = /\/main(-[A-Z0-9]+)?\.js$/;
// The stylesheet: `styles.css` in dev, `styles-<hash>.css` in a production build.
const STYLESHEET = /\/styles(-[A-Z0-9]+)?\.css$/;
// `--background` of the Spartan theme in apps/web/src/styles.css, dark and light.
const DARK_BACKGROUND = 'oklch(0.145 0 0)';
const LIGHT_BACKGROUND = 'oklch(1 0 0)';
// Smallest touch target on a phone.
const MIN_TARGET = 44;

async function expectTouchTarget(locator: Locator) {
  const box = await locator.boundingBox();
  // Round away sub-pixel layout while the sheet slides in.
  expect(Math.round(box?.width ?? 0)).toBeGreaterThanOrEqual(MIN_TARGET);
  expect(Math.round(box?.height ?? 0)).toBeGreaterThanOrEqual(MIN_TARGET);
}

test.describe('cold load', () => {
  // Ensure the requests below reach Playwright even after the initial sign-in.
  test.use({ serviceWorkers: 'block' });

  test('§11.3: design "Dunkel" stays after a reload and applies before the app renders', async ({
    page,
  }) => {
    const html = page.locator('html');
    await page.goto('/settings');
    await expect(html).not.toHaveClass(/\bdark\b/);

    await expectTouchTarget(page.getByRole('link', { name: 'Einstellungen' }));
    await page.getByRole('button', { name: /^Design/ }).click();
    const sheet = page.getByRole('dialog');
    await expectTouchTarget(sheet.getByRole('button', { name: 'Schließen' }));
    await sheet.getByRole('radio', { name: /^Dunkel/ }).click();

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('button', { name: /^Design/ })).toContainText('Dunkel');
    await expect(html).toHaveClass(/\bdark\b/);
    await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#0a0a0a');

    // Hold back the app bundle: what the page shows now comes from index.html alone.
    await page.route(APP_BUNDLE, (route) => route.abort());
    await page.reload();

    await expect(html).toHaveClass(/\bdark\b/);
    await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#0a0a0a');
    await expect(page.locator('body')).toHaveCSS('background-color', DARK_BACKGROUND);
    await expect(page.locator('ta-root')).toBeEmpty();

    // Before the stylesheet arrives the page must not paint light colours either, as it would
    // with critical CSS inlined from the light :root variables.
    await page.route(STYLESHEET, (route) => route.abort());
    await page.reload();

    await expect(html).toHaveClass(/\bdark\b/);
    await expect(page.locator('body')).not.toHaveCSS('background-color', LIGHT_BACKGROUND);
  });
});

test('§11.3: the sheet overlay is no popover, so it stays below position-fixed elements', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: /^Design/ }).click();
  await expect(page.getByRole('dialog').getByRole('radio').first()).toBeVisible();

  await expect(page.locator('.cdk-overlay-popover')).toHaveCount(0);
  await expect(page.locator('.cdk-overlay-pane').first()).toBeAttached();
});

test('§14.1: server settings show when the next backup will run', async ({ page }) => {
  await page.goto('/settings?area=server');
  await expect(page.getByTestId('backup-status')).toContainText('Nächste Sicherung');
});
