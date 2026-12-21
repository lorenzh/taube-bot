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
        { role: 'user', text: 'What time in Copenhagen?', createdAt: '2026-03-01T10:01:00Z' },
        { role: 'agent', text: 'At noon.', createdAt: '2026-03-01T10:02:00Z' },
      ],
    },
  ]);
  await page.getByRole('link', { name: 'Suche' }).click();
  await page.getByRole('searchbox').fill('Copenhagen');
  await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  const hits = page.getByRole('button').filter({ hasText: agent.name });
  await expect(hits).toHaveCount(2);
  await expect(hits.locator('mark')).toHaveText(['Copenhagen', 'Copenhagen']);
  await expect(hits.locator('time')).toHaveCount(2);
  await hits.filter({ hasText: 'Wednesday in Copenhagen' }).click();
  await expect(page.getByText('When do we meet?')).toBeVisible();
  await expect(page.getByText('Wednesday in Copenhagen')).toBeVisible();
  const entries = page.locator('ta-search-history article');
  await expect(entries).toHaveCount(4);
  await expect(entries.locator('header strong')).toHaveText(['Du', agent.name, 'Du', agent.name]);
  await expect(entries.locator('time')).toHaveCount(4);
  await expect(entries.first()).toHaveCSS('border-bottom-width', '1px');
  await expect(entries.getByText('Treffer', { exact: true })).toHaveCount(1);
  await expect(entries.locator('mark')).toHaveCount(1);
  const match = page.locator('[data-match]');
  await expect(match.getByText('Treffer', { exact: true })).toBeVisible();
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
    await expect(selected.getByText('Treffer', { exact: true })).toBeVisible();
    await expect(selected.locator('p')).toHaveText(target.excerpt);
    await expect(selected.locator('b')).toHaveCount(0);
    await expect(page.locator('mark')).toHaveText(['Café', 'CAFE']);
    await expect(page.getByText('Café nearby')).toBeVisible();
  });
});
