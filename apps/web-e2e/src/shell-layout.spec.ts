import type { Locator, Page } from '@playwright/test';
import { createAgent } from './support/chat-data';
import { expect, test } from './support/signed-in';

async function expectTouchTarget(target: Locator) {
  const box = await target.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

test('§11.3: navigation marks the current page and retains touch targets', async ({ page }) => {
  await page.goto('/settings?area=server');
  const header = page.getByRole('banner');
  const settings = header.getByRole('link', { name: 'Einstellungen' });
  await expect(settings).toHaveAttribute('aria-current', 'page');
  const sections = page.getByRole('navigation', { name: 'Server', exact: true });
  await expect(sections.getByRole('link')).toHaveCount(7);
  await expect(sections.getByRole('link', { name: 'Globale Skills' })).toHaveAttribute(
    'href',
    '/skills',
  );
  for (const link of await header.getByRole('link').or(sections.getByRole('link')).all()) {
    await expectTouchTarget(link);
  }
  await expectNoOverflow(page);
});

test('§11.1: the chat replaces global navigation until the user returns to the list', async ({
  page,
}) => {
  const agent = await createAgent(page, 'W'.repeat(48));
  await page.goto('/agents/' + agent.id);
  await expect(page.getByTestId('chat-title')).toHaveText(agent.name);
  const banner = page.getByRole('banner');
  await expect(banner).toBeHidden();
  await expect(page.getByRole('link', { name: /Einstellungen/ })).toHaveCount(0);
  const settings = page.getByRole('button', { name: /Einstellungen/ });
  await expect(settings).toHaveAccessibleName('Agent-Einstellungen');
  const back = page.getByTestId('back');
  const trigger = page.getByTestId('chat-menu');
  for (const target of [back, settings, trigger]) {
    await expectTouchTarget(target);
    expect((await target.boundingBox())?.y).toBe((await back.boundingBox())?.y);
  }
  await expectNoOverflow(page);

  await trigger.press('Enter');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  for (const item of await menu.getByRole('menuitem').all()) {
    await expectTouchTarget(item);
  }
  await expectNoOverflow(page);
  await menu.getByRole('menuitem', { name: 'Suche' }).press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await back.click();
  await expect(page.getByRole('heading', { name: 'Agents', exact: true })).toBeVisible();
  await expect(banner.getByRole('link', { name: 'Einstellungen' })).toBeVisible();
});

test('§11.1: the chat menu opens search and app settings', async ({ page }) => {
  const agent = await createAgent(page, 'Navigation');
  await page.goto('/agents/' + agent.id);
  const trigger = page.getByTestId('chat-menu');
  await trigger.click();
  await page.getByRole('menuitem', { name: 'Suche' }).click();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('chat-title')).toHaveText(agent.name);
  await trigger.click();
  await page.getByRole('menuitem', { name: 'App-Einstellungen' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen', exact: true })).toBeVisible();
});
