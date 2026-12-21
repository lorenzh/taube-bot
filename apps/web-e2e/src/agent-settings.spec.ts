import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { createAgent } from './support/chat-data';
import { expect, test } from './support/signed-in';

// Only seed the isolated Playwright database, which has no provider or launcher.
function syntheticTarget(add: boolean) {
  const script = `
    import { Database } from 'bun:sqlite';
    const db = new Database(process.env.FILE, { readwrite: true });
    db.run('PRAGMA busy_timeout = 5000');
    const models = JSON.stringify(['synthetic-model']);
    if (process.env.ADD === 'true') {
      db.run("INSERT OR IGNORE INTO backend_logins (backend,state,models,efforts) VALUES ('grok','ready',?,?)", [models, JSON.stringify(['low'])]);
    } else {
      db.run("DELETE FROM backend_logins WHERE backend='grok' AND models=?", [models]);
    }
  `;
  const file = join(import.meta.dirname, '../../../tmp/e2e-data/db/taube-bot.sqlite');
  execFileSync('bun', ['-e', script], { env: { ...process.env, FILE: file, ADD: String(add) } });
}

async function choose(page: Page, row: RegExp, value: string) {
  await page.getByRole('button', { name: row }).click();
  await page.getByRole('radio', { name: value }).click();
}

test('§9.1: confirm a session change and preserve per-agent choices across reloads', async ({
  page,
}) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Editor');
  syntheticTarget(true);
  try {
    await page.goto(`/agents/${agent.id}`);
    const settings = page.getByRole('button', { name: 'Agent-Einstellungen' });
    await expect(settings).toBeVisible();
    expect((await settings.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await settings.click();
    await choose(page, /^Backend /, 'Grok');
    await choose(page, /^Modell /, 'synthetic-model');
    await choose(page, /^Reasoning-Effort /, 'low');
    await page.getByTestId('save').click();
    await expect(page.getByRole('alert')).toContainText('Grok');
    await page.getByTestId('cancel').click();
    await page.getByTestId('save').click();
    await page.getByTestId('confirm').click();
    await expect(page.getByTestId('save')).toBeDisabled();
    await expect(page.getByText('Gespeichert', { exact: false })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: /Backend Grok/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Modell synthetic-model/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Reasoning-Effort low/ })).toBeVisible();
    await choose(page, /^Arbeitsweise /, 'Selbstständig');
    await page.getByTestId('save').click();
    await expect(page.getByText('Gespeichert', { exact: false })).toBeVisible();
    await page.getByRole('link', { name: 'Zurück zum Chat' }).click();
    await expect(page.getByTestId('chat-title')).toHaveText(agent.name);
  } finally {
    syntheticTarget(false);
  }
});
