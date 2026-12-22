import { createAgent, seedChat, selectLatest } from './support/chat-data';
import { expect, test } from './support/signed-in';

test.describe('intercepted requests', () => {
  // This scenario replaces responses before the app loads. Keep Playwright in control of those requests.
  test.use({ serviceWorkers: 'block' });
  test('§11.1: cards, nested work, scoped stop, read-only history and offline fallback', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
    const agent = await createAgent(page, 'Delegation');
    const startedAt = new Date().toISOString();
    seedChat(agent.id, [
      {
        startedAt,
        closed: true,
        messages: [
          { role: 'agent', text: 'Research started', createdAt: startedAt, sessionId: 'main' },
        ],
      },
    ]);
    const child = {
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
      requestId: 'sample-1',
      lastEvent: 'Reading samples',
      result: null,
      prompt: 'Gather samples',
    };
    const nested = {
      ...child,
      id: 'nested',
      title: 'Count',
      grandchild: true,
      parentId: 'child',
      endedAt: startedAt,
      status: 'completed',
      result: 'Four samples',
    };
    const orphan = { ...nested, id: 'other', title: 'Unknown parent', parentId: null };
    let stopped = false;
    let reads = 0;
    await page.route('**/api/subagents/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/child/stop')) {
        stopped = true;
        return route.fulfill({ json: { stopped } });
      }
      const row = stopped ? { ...child, status: 'interrupted', endedAt: startedAt } : child;
      if (url.pathname.endsWith('/child')) {
        reads++;
        return route.fulfill({
          json: {
            row,
            turns: [
              {
                prompt: child.prompt,
                response: 'Live answer',
                tools: [{ title: 'read', kind: 'read', status: 'done' }],
              },
            ],
          },
        });
      }
      if (url.pathname.endsWith('/nested'))
        return route.fulfill({ json: { row: nested, turns: null } });
      return route.fulfill({ json: [row, nested, orphan] });
    });
    await page.goto('/agents/' + agent.id);
    await selectLatest(page);
    const cards = page.getByTestId('subagent-card');
    await expect(cards).toHaveCount(2);
    expect(reads).toBe(0);
    await cards.first().getByRole('button').first().click();
    await expect(cards.first()).toContainText('Gather samples');
    await cards.first().getByTestId('history').click();
    await expect(page.getByText('Live answer')).toBeVisible();
    await expect(page.getByTestId('tool-calls')).toHaveCount(1);
    await expect(page.locator('textarea')).toHaveCount(0);
    await page.getByTestId('stop-child').click();
    await expect(page.getByTestId('stop-child')).toHaveCount(0);
    expect(stopped).toBe(true);
    await page.getByTestId('children').click();
    await expect(page.getByText(orphan.title)).toBeVisible();
    await page.getByText(nested.title, { exact: true }).click();
    await expect(page.getByTestId('offline-history')).toBeVisible();
    await expect(page.getByText(nested.result)).toBeVisible();
  });
});
