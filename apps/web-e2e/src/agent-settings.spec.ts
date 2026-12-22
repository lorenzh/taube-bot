import { choose, syntheticTargets } from './support/agent-form';
import { createAgent } from './support/chat-data';
import { expect, test } from './support/signed-in';

test('§9.1: confirm a session change and preserve per-agent choices across reloads', async ({
  page,
}) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Editor');
  syntheticTargets(true);
  try {
    await page.goto(`/agents/${agent.id}`);
    const settings = page.getByRole('button', { name: 'Agent-Einstellungen' });
    await expect(settings).toBeVisible();
    expect((await settings.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await settings.click();
    await expect(page.getByRole('link', { name: 'Zurück zum Chat' })).toBeVisible();
    await expect(page.getByRole('banner')).toBeHidden();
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
    syntheticTargets(false);
  }
});

test('§3.4: edit only the setup script, keep it literal and guard unsaved changes', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Setup');
  await page.goto('/agents/' + agent.id + '/settings');
  const setup = page.getByRole('link', { name: 'Setup', exact: true });
  await expect(setup).toContainText('Kein Setup-Skript hinterlegt');
  await setup.click();
  const script = '# Vorbereitung\necho "<b>Test</b>"';
  await page.getByTestId('edit').click();
  const field = page.getByRole('textbox', { name: 'Setup' });
  await field.fill(script);
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByTestId('file-back').click();
  await expect(field).toHaveValue(script);
  await page.getByTestId('preview').click();
  const view = page.locator('ta-source-view');
  await expect(view).toHaveText(script);
  await expect(view.locator('b')).toHaveCount(0);
  await expect(view).toHaveCSS('font-family', /monospace/);
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith('/api/agents/' + agent.id),
  );
  await page.getByTestId('save').click();
  const response = await saved;
  expect(response.request().postDataJSON()).toEqual({ setupScript: script });
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
  await page.getByTestId('file-back').click();
  await expect(setup).toContainText('# Vorbereitung');
  await setup.click();
  await page.reload();
  await expect(view).toHaveText(script);
});
