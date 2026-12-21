import { expect, test } from './support/signed-in';

test('§11.3: navigation marks the current page and retains touch targets', async ({ page }) => {
  await page.goto('/settings?area=server');
  const header = page.getByRole('banner');
  const settings = header.getByRole('link', { name: 'Einstellungen' });
  await expect(settings).toHaveAttribute('aria-current', 'page');
  const sections = page.getByRole('navigation', { name: 'Server', exact: true });
  await expect(sections.getByRole('link')).toHaveCount(4);
  for (const link of await header.getByRole('link').or(sections.getByRole('link')).all()) {
    const box = await link.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
