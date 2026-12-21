import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

// A synthetic key only for Playwright. Never mount host credentials into the test server.
const secrets = join(workspaceRoot, 'tmp/e2e-secrets');
mkdirSync(secrets, { recursive: true, mode: 0o700 });
const key = join(secrets, 'vault.key');
if (!existsSync(key))
  writeFileSync(key, randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });

const isCI = !!process.env['CI'];
const baseURL = process.env['BASE_URL'] ?? 'http://localhost:4200';
// Only for machines with a preinstalled Chromium that differs from Playwright's own build.
const executablePath = process.env['PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH'];
const launchOptions = executablePath ? { executablePath } : {};

// Chrome only: the assistant is used on Android Chrome and desktop Chrome.
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  webServer: [
    {
      // Locally nx runs and stops both servers. In CI Playwright starts them, and a server
      // started through nx would outlive Playwright's stop signal, so CI starts it directly.
      // Both keep the server's data in the git-ignored tmp/e2e-data (see the server's start target),
      // and both trust the loopback as the edge, so a test can name its own client address in
      // `X-Forwarded-For` (apps/web-e2e/src/support/signed-in.ts). The web server's proxy reaches
      // the server over 127.0.0.1 (apps/web/proxy.conf.json): through `::1`, which a CI runner
      // may prefer for `localhost`, the peer would not be in the edge network, every test would
      // count as one client and the passkey rate limit would fail them.
      env: { TAUBE_BOT_SECRETS: secrets },
      command: isCI
        ? 'TAUBE_BOT_DATA=$PWD/tmp/e2e-data EDGE_SUBNET=127.0.0.0/8 bun apps/server/src/main.ts'
        : 'bun nx run server:start',
      url: 'http://127.0.0.1:8080/api/health',
      reuseExistingServer: !isCI,
      cwd: workspaceRoot,
    },
    {
      command: isCI ? 'bun nx run web:serve:production' : 'bun nx run web:serve',
      url: baseURL,
      reuseExistingServer: !isCI,
      cwd: workspaceRoot,
    },
  ],
  // One server and one database: the tests run one after another, and `setup` goes first
  // because it registers the owner whose passkey every other test signs in with.
  workers: 1,
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts$/,
      use: { ...devices['Pixel 7'], launchOptions },
    },
    {
      name: 'desktop-chrome',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], launchOptions },
    },
    {
      name: 'android-chrome',
      dependencies: ['setup'],
      use: { ...devices['Pixel 7'], launchOptions },
    },
  ],
});
