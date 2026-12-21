import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAgent } from './support/chat-data';
import { issueSetupToken } from './support/e2e-owner';
import { addAuthenticator } from './support/webauthn';

const root = join(import.meta.dirname, '../../..');
test('§13: a real adapter streams a response to an authenticated chat', async ({ page }) => {
  test.setTimeout(60000);
  const dir = await mkdtemp(join(tmpdir(), 'adapter-browser-'));
  const { child, close } = await start(dir);
  try {
    const [chunk] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw new Error('Test server stopped early');
      }),
    ]);
    const origin = String(chunk).trim();
    expect(origin).toMatch(/^http:\/\/localhost:\d+$/);
    await addAuthenticator(page);
    await page.goto(origin);
    await page.getByLabel('Einrichtungs-Token').fill(issueSetupToken(dir));
    await page.getByLabel('Name des Passkeys').fill('Browser');
    await page.getByRole('button', { name: 'Passkey anlegen' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    const agent = await createAgent(page, 'Adapter');
    await page.goto(origin + '/agents/' + agent.id);
    await page.getByTestId('message-input').fill('Hello');
    await observeStream(page);
    await page.getByTestId('send').click();
    await expect(page.locator('html')).toHaveAttribute(
      'data-observed-stream',
      /^Hello(?: there\.)?$/,
      { timeout: 30000 },
    );
    await expect(page.getByTestId('message').filter({ hasText: 'Hello there.' })).toBeVisible({
      timeout: 15000,
    });
    await page.reload();
    await expect(page.getByTestId('message').filter({ hasText: 'Hello there.' })).toBeVisible();
  } finally {
    await close();
    await rm(dir, { recursive: true, force: true });
  }
});

async function stop(child: ReturnType<typeof spawn>) {
  if (child.exitCode === null && child.signalCode === null) {
    const exit = once(child, 'exit');
    child.kill();
    await exit;
  }
}

// The adapter can emit both chunks in one browser frame. Observe the live
// region before sending so even a short-lived stream is distinguished from history.
async function observeStream(page: Page) {
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const text = document.querySelector('[data-testid="streamed-answer"]')?.textContent?.trim();
      if (text) {
        document.documentElement.dataset['observedStream'] = text;
        observer.disconnect();
      }
    });
    observer.observe(document.body, { subtree: true, characterData: true, childList: true });
  });
}

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  server.close();
  if (!address || typeof address === 'string') throw new Error('No test port');
  return String(address.port);
}
async function start(dir: string) {
  const options = {
    cwd: root,
    stdio: ['ignore', 'pipe', 'inherit'] as ['ignore', 'pipe', 'inherit'],
  };
  if (process.env['ADAPTER_COMPOSE'] !== '1') {
    const child = spawn('bun', ['apps/server/src/e2e/adapter-server.ts', dir], options);
    return { child, close: () => stop(child) };
  }
  const args = ['compose', '-f', 'apps/web-e2e/compose.yaml', '-p', 'adapter-' + randomUUID()];
  const env = {
    ...process.env,
    TEST_PORT: await freePort(),
    TEST_DATA: dir,
    TEST_UID: String(process.getuid?.()),
    TEST_GID: String(process.getgid?.()),
  };
  const child = spawn('docker', [...args, 'run', '--rm', '-T', '--service-ports', 'adapter'], {
    ...options,
    env,
  });
  return {
    child,
    async close() {
      try {
        await stop(child);
      } finally {
        execFileSync('docker', [...args, 'down', '--remove-orphans'], {
          cwd: root,
          env,
          stdio: 'ignore',
        });
      }
    },
  };
}
