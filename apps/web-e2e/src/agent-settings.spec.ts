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
