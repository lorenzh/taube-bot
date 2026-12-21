import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { workspaceRoot } from '@nx/devkit';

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
      // Both keep the server's data in the git-ignored tmp/e2e-data (see the server's start target).
      command: isCI
        ? 'TAUBE_BOT_DATA=$PWD/tmp/e2e-data bun apps/server/src/main.ts'
        : 'bun nx run server:start',
      url: 'http://localhost:8080/api/health',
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
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], launchOptions } },
    { name: 'android-chrome', use: { ...devices['Pixel 7'], launchOptions } },
  ],
});
