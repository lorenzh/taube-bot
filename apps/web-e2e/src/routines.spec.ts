import { expect, test } from './support/signed-in';
import { createAgent } from './support/chat-data';

test('§7: create, pause, edit, resume and delete a scheduled routine', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
  const agent = await createAgent(page, 'Planner');
  await page.goto('/settings?area=server');
  await page.getByRole('link', { name: 'Routinen' }).click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('button', { name: /^Agent / }).click();
  await page.getByRole('radio', { name: agent.name }).click();
  await button('Routine anlegen').click();
  const name = page.getByLabel('Name', { exact: true });
  const cron = page.getByLabel('Cron-Ausdruck', { exact: true });
  for (const field of [name, cron]) {
    await expect(field).toHaveCSS('border-top-style', 'solid');
    await expect(field).toHaveCSS('border-top-width', '1px');
    await expect(field).not.toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  }
  await name.fill('Daily summary');
  await page.getByLabel('Auftrag', { exact: true }).fill('Prepare a summary.');
  await cron.fill('*/5 * * * *');
  await button('Speichern').click();
  await expect(page.getByRole('alert')).toContainText('15 Minuten');
  await cron.fill('30 7 * * *');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: /Benachrichtigung Bei Fehlern/ }).click();
  await page.getByRole('radio', { name: /Nie/ }).click();
  await page.getByRole('button', { name: /Verpasste Läufe Einmal nachholen/ }).click();
  await page.getByRole('radio', { name: /Überspringen/ }).click();
  await button('Speichern').click();
  await expect(page.getByRole('heading', { name: 'Daily summary' })).toBeVisible();
  await button('Pausieren').click();
  await button('Bearbeiten').click();
  await expect(page.getByRole('button', { name: /Benachrichtigung Nie/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Verpasste Läufe Überspringen/ })).toBeVisible();
  await page.getByLabel('Name', { exact: true }).fill('Morning summary');
  await button('Speichern').click();
  await button('Fortsetzen').click();
  await expect(button('Pausieren')).toBeVisible();
  await button('Verlauf').click();
  await expect(page.getByText('Noch keine Läufe.')).toBeVisible();
  await button('Löschen').click();
  await button('Endgültig löschen').click();
  await expect(page.getByText('Noch keine Routinen.')).toBeVisible();
});
