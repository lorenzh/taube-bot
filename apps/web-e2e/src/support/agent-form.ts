import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

// Only seed the isolated Playwright database, which has no provider or launcher.
export function syntheticTargets(add: boolean) {
  const script = `
    import { Database } from 'bun:sqlite';
    const db = new Database(process.env.FILE, { readwrite: true });
    db.run('PRAGMA busy_timeout = 5000');
    const models = JSON.stringify(['synthetic-model']);
    if (process.env.ADD === 'true') {
      db.run("INSERT OR IGNORE INTO backend_logins (backend,state,models,efforts) VALUES ('grok','ready',?1,?2),('codex','ready',?1,?2)", [models, JSON.stringify(['low'])]);
    } else {
      db.run("DELETE FROM backend_logins WHERE backend IN ('grok','codex') AND models=?", [models]);
    }
  `;
  const file = join(import.meta.dirname, '../../../../tmp/e2e-data/db/taube-bot.sqlite');
  execFileSync('bun', ['-e', script], { env: { ...process.env, FILE: file, ADD: String(add) } });
}

export async function choose(page: Page, row: RegExp, value: string) {
  await page.getByRole('button', { name: row }).click();
  await page.getByRole('radio', { name: value }).click();
}
