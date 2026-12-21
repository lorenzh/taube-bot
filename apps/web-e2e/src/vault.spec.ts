import { conversation, createAgent, seedChat } from './support/chat-data';
import { expect, test } from './support/signed-in';

test('§5.1, §5.2, §6: write-only values, rules review and history', async ({ page }) => {
  const name = 'synthetic-' + Date.now().toString(36);
  await page.goto('/settings?area=server');
  await page.getByRole('link', { name: 'Vault' }).click();
  await page.getByRole('button', { name: 'Eintrag anlegen' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Host (optional)').fill('example.test');
  const programs = page.getByLabel(/Erlaubte Programme/);
  await programs.fill('sh');
  await expect(page.getByRole('checkbox', { name: /Ich erlaube/ })).toBeVisible();
  const save = page.getByRole('button', { name: 'Regeln speichern' });
  await expect(save).toBeDisabled();
  await programs.fill('git');
  await page.getByLabel(/Geheime Feldnamen/).fill('token');
  await save.click();
  const value = page.locator('input[type=password]');
  await value.fill('short');
  await expect(page.getByText(/Weniger als acht/)).toBeVisible();
  await page.getByRole('button', { name: 'Werte setzen' }).click();
  await expect(page.getByText(/Gesetzt · neu setzen/)).toBeVisible();
  await expect(value).toHaveValue('');
  await page.reload();
  await expect(value).toHaveValue('');
  await page.getByRole('button', { name: 'Zuweisen' }).first().click();
  await page.getByRole('button', { name: 'Entziehen' }).first().click();
  await page.getByRole('link', { name: /Verlauf/ }).click();
  await expect(page.getByText('Wert gesetzt', { exact: true })).toBeVisible();
  await expect(page.getByText('Entzogen', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('short');
  await page.getByRole('button', { name: /Ereignis Alle/ }).click();
  await page.getByRole('radio', { name: 'Entzogen' }).click();
  await expect(page.getByText('Wert gesetzt', { exact: true })).toHaveCount(0);
  await expect(page.locator('summary').getByText('Entzogen', { exact: true })).toBeVisible();
});

test.describe('intercepted requests', () => {
  // This scenario replaces responses before the app loads. Keep Playwright in control of those requests.
  test.use({ serviceWorkers: 'block' });
  test('§5.2: review a request from chat and refuse a stale write', async ({ page }) => {
    const agent = await createAgent(page, 'Reviewer');
    const name = 'request-' + Date.now().toString(36);
    const entry = await page.evaluate(async (name) => {
      const response = await fetch('/api/vault', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name,
          type: 'cli-token',
          programs: ['git'],
          secretFields: ['token'],
        }),
      });
      if (!response.ok) throw new Error('test entry failed');
      return (await response.json()) as { id: string };
    }, name);
    // Simulate only the requesting agent. All reads and writes in the review use the real API.
    await page.route(
      '**/api/vault',
      async (route) => {
        await route.fulfill({ json: [{ ...entry, createdBy: agent.id }] });
      },
      { times: 1 },
    );
    await page.goto('/agents/' + agent.id);
    await page.getByRole('link', { name: new RegExp('Vault-Anfrage.*' + name) }).click();
    const value = page.locator('input[type=password]');
    await value.fill('synthetic');
    const updated = await page.evaluate(
      async (id) =>
        (
          await fetch('/api/vault/' + id, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ host: 'changed.test' }),
          })
        ).ok,
      entry.id,
    );
    expect(updated).toBe(true);
    await page.getByRole('button', { name: 'Werte setzen' }).click();
    await expect(page.getByRole('alert')).toContainText('Bitte prüfe');
    await expect(value).toHaveValue('');
    await page.getByRole('button', { name: 'Aktualisieren' }).click();
    await expect(page.getByText(/changed.test/)).toBeVisible();
    await page.getByRole('button', { name: 'Anfrage ablehnen' }).click();
    await expect(page.getByText(/Abgelehnt/)).toBeVisible();
  });
});

test('§6: a turn link opens the matching message beyond the first history page', async ({
  page,
}) => {
  const agent = await createAgent(page, 'History');
  const start = new Date('2026-03-01T10:00:00.000Z');
  seedChat(agent.id, [
    { startedAt: start.toISOString(), closed: true, messages: conversation(60, start) },
  ]);
  await page.goto('/agents/' + agent.id + '?request=' + agent.id + '-message-0');
  const target = page.locator('[data-audit-target]');
  await expect(target).toContainText('Message 1');
  await expect(target).toBeInViewport();
});
