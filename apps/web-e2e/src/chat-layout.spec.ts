import { createAgent, seedChat, selectLatest } from './support/chat-data';
import { expect, test } from './support/signed-in';

test.use({ serviceWorkers: 'block' });

test('§11.1: long sub-agent identifiers wrap and card actions remain together', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
  const agent = await createAgent(page, 'Layout');
  const startedAt = new Date().toISOString();
  seedChat(agent.id, [
    {
      startedAt,
      closed: true,
      messages: [{ role: 'agent', text: 'Started', createdAt: startedAt, sessionId: 'main' }],
    },
  ]);
  const row = {
    id: 'child',
    title: 'Collect samples',
    parentId: 'main',
    grandchild: false,
    startedAt,
    endedAt: null,
    status: 'running',
    target: 'worker',
    model: 'small',
    effort: 'normal',
    requestId: 'a'.repeat(64),
    lastEvent: 'Collecting samples',
    result: null,
    prompt: 'Read ' + 'b'.repeat(100),
  };
  await page.route('**/api/subagents/**', (route) =>
    route.fulfill({
      json: new URL(route.request().url()).pathname.endsWith('/child') ? { row, turns: [] } : [row],
    }),
  );
  await page.goto('/agents/' + agent.id);
  await selectLatest(page);
  const card = page.getByTestId('subagent-card');
  const toggle = card.getByRole('button', { expanded: false });
  await toggle.press('Enter');
  await expect(card).toContainText(row.prompt);
  const history = card.getByTestId('history');
  const stop = card.getByTestId('stop-child');
  await expect(history).toBeVisible();
  await expect(stop).toBeVisible();
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  for (const action of [history, stop]) {
    expect(await action.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
      44,
    );
  }
  expect(await history.evaluate((el) => el.getBoundingClientRect().top)).toBe(
    await stop.evaluate((el) => el.getBoundingClientRect().top),
  );
});
