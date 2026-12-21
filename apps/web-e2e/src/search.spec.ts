import { expect, test } from './support/signed-in';
import { createAgent, seedChat } from './support/chat-data';

test('§11.2: opens the matching message in its conversation', async ({ page }) => {
  const agent = await createAgent(page, 'Library');
  const createdAt = '2026-03-01T10:00:00Z';
  seedChat(agent.id, [
    {
      startedAt: createdAt,
      closed: true,
      messages: [
        { role: 'user', text: 'When do we meet?', createdAt },
        { role: 'agent', text: 'Wednesday in Copenhagen', createdAt },
      ],
    },
  ]);
  await page.getByRole('link', { name: 'Suche' }).click();
  await page.getByRole('searchbox').fill('Copenhagen');
  await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  await page
    .getByRole('button', { name: new RegExp(agent.name) })
    .first()
    .click();
  await expect(page.getByText('When do we meet?')).toBeVisible();
  await expect(page.getByText('Wednesday in Copenhagen')).toBeVisible();
  const match = page.locator('[data-match]');
  await expect(match.locator('mark')).toHaveText(['Copenhagen']);
  await expect(match.locator('p')).toHaveText('Wednesday in Copenhagen');
  await expect(match).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(match).toHaveCSS('border-left-width', '0px');
  const title = page.getByRole('heading', { name: agent.name, exact: true });
  expect(await match.evaluate((el) => el.getBoundingClientRect().left)).toBe(
    await title.evaluate((el) => el.getBoundingClientRect().left),
  );
  const back = page.getByRole('button', { name: 'Zurück zu den Treffern' });
  expect(await back.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await back.click();
  await expect(page.getByRole('searchbox')).toHaveValue('Copenhagen');
});

test.describe('§11.2: sub-agent result', () => {
  test.use({ serviceWorkers: 'block' });

  test('marks repeated terms only in the selected excerpt and preserves literal markup', async ({
    page,
  }) => {
    const target = {
      id: -1,
      agent: 'samples',
      name: 'Reports',
      archived: 1,
      at: '2026-03-01T10:00:00Z',
      excerpt: '<b>Café</b> / CAFE',
    };
    const messages = [{ id: 1, role: 'agent', body: 'Café nearby', at: target.at }];
    await page.route('**/api/search', (route) => route.fulfill({ json: [target] }));
    await page.route('**/api/search/-1', (route) => route.fulfill({ json: { target, messages } }));
    await page.getByRole('link', { name: 'Suche' }).click();
    await page.getByRole('searchbox').fill('cafe');
    await page.getByRole('button', { name: 'Suchen', exact: true }).click();
    await page.getByRole('button', { name: /Reports/ }).click();
    const selected = page.locator('[data-match]');
    await expect(selected.locator('header')).toContainText('Ergebnis eines Sub-Agents');
    await expect(selected.locator('p')).toHaveText(target.excerpt);
    await expect(selected.locator('b')).toHaveCount(0);
    await expect(page.locator('mark')).toHaveText(['Café', 'CAFE']);
    await expect(page.getByText('Café nearby')).toBeVisible();
  });
});
