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
  const editor = page.locator('ta-source-editor');
  const field = editor.getByRole('textbox', { name: 'Setup', exact: true });
  const view = editor.locator('ta-source-view[aria-hidden="true"]');
  const save = page.getByTestId('save');
  await expect(save).toBeVisible();
  await expect(save).toBeDisabled();
  await field.fill(script);
  await expect(view.getByText('echo', { exact: true })).toBeVisible();
  await expect(view).toHaveText(script);
  await expect(view.locator('b')).toHaveCount(0);
  await expect(field).toHaveCSS('font-family', /monospace/);
  await expect(save).toBeEnabled();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByTestId('file-back').click();
  await expect(field).toHaveValue(script);
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().endsWith('/api/agents/' + agent.id),
  );
  await save.click();
  const response = await saved;
  expect(response.request().postDataJSON()).toEqual({ setupScript: script });
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
  await page.getByTestId('file-back').click();
  await expect(setup).toContainText('# Vorbereitung');
  await setup.click();
  await page.reload();
  await expect(field).toHaveValue(script);
  await expect(view).toHaveText(script);
});

test('§9.3: highlighted text follows the textarea through wrapping and scrolling', async ({
  page,
}) => {
  const agent = await createAgent(page, 'Scroll');
  await page.goto('/agents/' + agent.id + '/settings/instructions');
  const area = page.getByRole('textbox', { name: 'Anweisungen', exact: true });
  const mirror = page.locator('ta-source-editor ta-source-view');
  const line = '# Title\n**Details**\n\t- ' + 'x'.repeat(100) + '\n';
  await area.fill(line.repeat(32));
  await area.evaluate((field) => {
    field.scrollTop = field.scrollHeight;
  });
  const top = await area.evaluate((field) => field.scrollTop);
  expect(top).toBeGreaterThan(0);
  await expect(mirror).toHaveJSProperty('scrollTop', top);
  await expect(mirror).toHaveJSProperty(
    'scrollHeight',
    await area.evaluate((field) => field.scrollHeight),
  );
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(mirror).toBeHidden();
  await expect(area).toHaveValue(line.repeat(32));
});
