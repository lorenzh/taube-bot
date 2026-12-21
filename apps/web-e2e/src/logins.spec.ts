import { expect, test } from './support/signed-in';

test('§11.7: status and default backend work without a launcher', async ({ page }) => {
  await page.goto('/settings?area=server');
  await page.getByRole('link', { name: 'Backend-Logins' }).click();
  await expect(page.getByRole('button', { name: 'Anmelden' })).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Anmelden' }).first()).toBeDisabled();
  await page.getByRole('button', { name: /Standard-Backend/ }).click();
  await page.getByRole('radio', { name: 'Codex' }).click();
  await expect(page.getByRole('button', { name: /Standard-Backend Codex/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Standard-Backend Codex/ })).toBeVisible();
  await page.getByRole('button', { name: /Standard-Backend/ }).click();
  await page.getByRole('radio', { name: 'Claude' }).click();
});

test.describe('intercepted requests', () => {
  // This scenario replaces responses before the app loads. Keep Playwright in control of those requests.
  test.use({ serviceWorkers: 'block' });
  test('§11.7: the login view binds the pasted code to its PTY and clears it', async ({ page }) => {
    const id = crypto.randomUUID();
    const session = {
      id,
      url: 'https://claude.ai/oauth/authorize?state=synthetic',
      code: null,
      acceptsCode: true,
      output: '',
      expiresAt: '2026-03-01T10:10:00.000Z',
    };
    const row = {
      backend: 'claude',
      preferred: true,
      available: true,
      state: 'unknown',
      modes: [],
      mode: 'acceptEdits',
      lastSuccess: null,
      lastFailure: null,
      result: null,
    };
    let submitted: unknown;
    await page.route('**/api/logins', async (route) => {
      if (route.request().method() === 'POST') {
        submitted = route.request().postDataJSON();
      }
      await route.fulfill({ json: [{ ...row, session: { ...session, acceptsCode: !submitted } }] });
    });
    await page.goto('/logins');
    const link = page.getByRole('link', { name: /Anmeldung öffnen/ });
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toHaveAttribute('href', session.url);
    const code = page.getByLabel('Anmeldecode');
    await code.fill('synthetic#example');
    await page.getByRole('button', { name: 'Code senden' }).click();
    await expect(code).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('synthetic#example');
    expect(submitted).toEqual({ action: 'code', id, backend: 'claude', code: 'synthetic#example' });
  });
});
