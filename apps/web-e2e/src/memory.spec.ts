import { createAgent, conversation, seedChat } from './support/chat-data';
import { expect, test } from './support/signed-in';

// The snapshot fixture intercepts /api/context directly in Playwright.
test.use({ serviceWorkers: 'block' });

test('a global memory has restorable versions and confirmed deletion', async ({ page }) => {
  await page.goto('/settings?area=server');
  await page.getByRole('link', { name: 'Globale Erinnerungen' }).click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const title = 'Reise ' + Date.now().toString(36);
  await button('Neue Erinnerung').click();
  await page.getByLabel('Titel', { exact: true }).fill(title);
  await page.getByLabel('Inhalt', { exact: true }).fill('Bahn bevorzugen');
  await button('Speichern').click();
  const item = page.locator('ta-memory-item').filter({ hasText: title });
  await item.locator('summary').first().click();
  await button('Bearbeiten').click();
  await page.getByLabel('Inhalt', { exact: true }).fill('Direktzüge bevorzugen');
  await button('Speichern').click();
  await expect(item).toContainText('Direktzüge bevorzugen');
  await item.locator('summary').first().click();
  await button('Versionen').click();
  await button('Wiederherstellen').first().click();
  await expect(item.locator('summary').first()).toContainText('Bahn bevorzugen');
  await item.locator('summary').first().click();
  await button('Löschen').click();
  await button('Endgültig löschen').click();
  await expect(item).toHaveCount(0);
});

test('server settings and scoped agent memories link to context preview', async ({ page }) => {
  await page.goto('/settings?area=server');
  await page.getByRole('link', { name: 'Kontext & Memory' }).click();
  await expect(page.getByRole('button', { name: /Backend/ })).toBeVisible();
  await expect(page.getByLabel('Anzahl der Sessions')).toBeVisible();
  await page.goto('/');
  const agent = await createAgent(page, 'Travel');
  await page.goto('/agents/' + agent.id + '/settings');
  await page.getByRole('link', { name: 'Erinnerungen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Erinnerungen', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Kontext ansehen' }).click();
  await expect(page.getByRole('heading', { name: 'Kontext-Inspektor' })).toBeVisible();
  await expect(page.getByText('Nächster Start', { exact: true }).first()).toBeVisible();
});

test('message text is not included in the memory editor URL', async ({ page }) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Writer');
  const now = new Date();
  seedChat(agent.id, [
    { startedAt: now.toISOString(), closed: true, messages: conversation(2, now, 'Write') },
  ]);
  const id = await page.evaluate(async (agentId) => {
    const response = await fetch('/api/chat/' + agentId + '/messages');
    return ((await response.json()) as { messages: { id: number }[] }).messages[0]?.id;
  }, agent.id);
  await page.goto('/agents/' + agent.id + '/memory?messageId=' + id);
  await expect(page.getByLabel('Inhalt', { exact: true })).toHaveValue('Write 1');
  await expect(page).not.toHaveURL(/Write/);
});

test('historical context distinguishes recorded status and source from a preview', async ({
  page,
}) => {
  await page.goto('/');
  const agent = await createAgent(page, 'History');
  const id = agent.id;
  await page.route('**/api/context', async (route) => {
    const snapshot = {
      sessionId: 12,
      requestId: 'request-12',
      mode: 'fresh',
      backend: 'codex',
      status: 'completed',
      durationMs: 42,
      sectionId: 11,
      at: new Date().toISOString(),
      estimatedTokens: 3,
      blocks: [
        { kind: 'global', label: 'Global', text: '', tokens: 3, redacted: true },
        { kind: 'memory', label: 'Travel', text: '<b>Rail</b>', tokens: 3 },
      ],
      tools: [],
      excluded: ['#1 · age'],
    };
    await route.fulfill({
      json: { inspection: snapshot, summaries: [], sessionId: 12, canSummarize: false },
    });
  });
  await page.goto('/agents/' + id + '/context?request=request-12');
  await expect(
    page.getByText('Mögliche Zugangsdaten erkannt. Dieser Block ist ausgeblendet.'),
  ).toBeVisible();
  await expect(page.getByText('Abgeschlossen', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Zum Abschnitt' })).toHaveAttribute(
    'href',
    '/agents/' + id + '?messageId=11',
  );
  const record = page.locator('details').filter({ hasText: 'Travel' });
  await record.locator('summary').click();
  await expect(record.locator('pre')).toHaveText('<b>Rail</b>');
  await expect(page.getByRole('button', { name: 'Neu erstellen' })).toHaveCount(0);
  await page.unrouteAll({ behavior: 'wait' });
});
