import type { Page } from '@playwright/test';
import { choose, syntheticTargets } from './support/agent-form';
import { expect, test } from './support/signed-in';

test.beforeEach(() => syntheticTargets(true));
test.afterEach(() => syntheticTargets(false));

test('§9.1: create a personal bot from the list and open its chat with the saved settings', async ({
  page,
}) => {
  const name = `Lektor ${Date.now().toString(36)}`;
  const instruction = 'Prüfe meine Texte auf Tippfehler.';
  await page.getByRole('link', { name: 'Bot erstellen' }).click();
  await expect(page).toHaveURL(/\/create-agent$/);
  const submit = page.getByRole('button', { name: 'Bot erstellen' });
  await expect(submit).toBeDisabled();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel(/Anweisungen/).fill(instruction);
  await expect(page.getByRole('button', { name: 'Backend Grok' })).toBeVisible();
  await choose(page, /^Modell /, 'synthetic-model');
  await choose(page, /^Reasoning-Effort /, 'low');
  await choose(page, /^Arbeitsweise /, 'Selbstständig');
  await submit.click();

  await expect(page).toHaveURL(/\/agents\/[^/]+$/);
  await expect(page.getByTestId('chat-title')).toHaveText(name);
  const saved = await page.evaluate(async () => {
    const response = await fetch(`/api${location.pathname}`);
    return response.json() as Promise<unknown>;
  });
  expect(saved).toMatchObject({
    name,
    instruction,
    backend: 'grok',
    model: 'synthetic-model',
    effort: 'low',
    workingMode: 'self',
  });
  await page.getByTestId('back').click();
  await expect(page.getByTestId('agent-row').filter({ hasText: name })).toContainText('Grok');
});

test('§9.1: correct a reserved name without losing the instructions', async ({ page }) => {
  await page.goto('/create-agent');
  const name = page.getByLabel('Name', { exact: true });
  const instructions = page.getByLabel(/Anweisungen/);
  const submit = page.getByRole('button', { name: 'Bot erstellen' });
  await name.fill('Taube');
  await instructions.fill('Schreibe kurze Antworten.');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText(
    'Dieser Name gehört zum eingebauten Agent Taube.',
  );
  await expect(instructions).toHaveValue('Schreibe kurze Antworten.');
  const corrected = `Möwe ${Date.now().toString(36)}`;
  await name.fill(corrected);
  await submit.click();
  await expect(page.getByTestId('chat-title')).toHaveText(corrected);
});

async function saveInstructions(page: Page, value: string) {
  const field = page.getByRole('textbox', { name: 'Anweisungen', exact: true });
  const view = page.locator('ta-source-editor ta-source-view[aria-hidden="true"]');
  const save = page.getByTestId('save');
  await expect(save).toBeVisible();
  await expect(save).toBeDisabled();
  await field.fill(value);
  await expect(view).toHaveText(value);
  await expect(save).toBeEnabled();
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/api/agents/'),
  );
  await save.click();
  const response = await saved;
  expect(response.ok()).toBe(true);
  expect(response.request().postDataJSON()).toEqual({ instruction: value });
  await expect(page.getByText('Gespeichert', { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  await page.reload();
  await expect(field).toHaveValue(value);
  await expect(view).toHaveText(value);
}

test('§9.3: edit and clear the instructions of an existing bot across reloads', async ({
  page,
}) => {
  const name = `Editor ${Date.now().toString(36)}`;
  const draft = '# Stil\nKurz mit `Beispielen`.';
  const token = '**Kurz**';
  const initial = draft.replace('Kurz', token);
  const caret = draft.indexOf('Kurz') + token.length;
  const updated = 'Antworte auf Deutsch.\nBegründe jede Änderung.';
  await page.goto('/create-agent');
  const editor = page.locator('ta-source-editor');
  const field = editor.getByRole('textbox', { name: 'Anweisungen (optional)', exact: true });
  const view = editor.locator('ta-source-view[aria-hidden="true"]');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await field.fill(draft);
  await field.evaluate((el: HTMLTextAreaElement) => {
    const start = el.value.indexOf('Kurz');
    el.setSelectionRange(start, start + 'Kurz'.length);
  });
  await page.keyboard.type(token);
  await expect(view.getByText(token, { exact: true })).toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveJSProperty('selectionStart', caret);
  await expect(field).toHaveJSProperty('selectionEnd', caret);
  await expect(field).toHaveValue(initial);
  await page.getByRole('button', { name: 'Bot erstellen' }).click();
  await expect(page.getByTestId('chat-title')).toHaveText(name);
  await page.getByRole('button', { name: 'Agent-Einstellungen' }).click();
  const summary = page.getByRole('link', { name: 'Anweisungen', exact: true });
  await expect(summary).toContainText('# Stil');
  await summary.click();
  await expect(editor.locator('textarea')).toHaveValue(initial);
  await expect(view).toHaveText(initial);
  await saveInstructions(page, updated);
  await saveInstructions(page, '');
  await page.getByTestId('file-back').click();
  await expect(page.getByRole('button', { name: 'Backend Grok' })).toBeVisible();
  await expect(summary).toContainText('Keine Anweisungen hinterlegt');
});
