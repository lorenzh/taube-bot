import type { Page } from '@playwright/test';
import { conversation, createAgent, seedChat } from './support/chat-data';
import { expect, test } from './support/signed-in';

async function setup(page: Page) {
  await page.goto('/');
  const agent = await createAgent(page, 'Sessions');
  const start = new Date('2026-03-20T08:00:00.000Z');
  const later = new Date('2026-03-21T09:00:00.000Z');
  seedChat(agent.id, [
    { startedAt: start.toISOString(), closed: true, messages: conversation(2, start, 'Archive') },
    { startedAt: later.toISOString(), closed: false, messages: conversation(4, later, 'Current') },
  ]);
  await page.goto('/agents/' + agent.id);
  await expect(page.getByTestId('empty-chat')).toBeVisible();
  return agent.id;
}

test('resume an older thread without showing a newer conversation', async ({ page }) => {
  const id = await setup(page);
  const history = page.getByTestId('session-history');
  await history.click();
  const rows = page.getByTestId('session-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('Current 1');
  await expect(rows.last()).toContainText('2 Nachrichten');
  await rows.last().click();
  await expect(page.getByTestId('message-text')).toHaveText(['Archive 1', 'Archive 2']);
  await history.click();
  await expect(rows.last()).toHaveAttribute('aria-current', 'true');
  await page.getByRole('dialog').getByRole('button', { name: 'Neue Session beginnen' }).click();
  await expect(page.getByTestId('empty-chat')).toBeVisible();
  await history.click();
  await rows.last().click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByTestId('message-text')).toHaveText(['Archive 1', 'Archive 2']);
  const send = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/chat/' + id + '/messages'),
  );
  await page.getByTestId('message-input').fill('Continue here');
  await page.getByTestId('send').click();
  const body = (await send).postDataJSON();
  expect(body).toMatchObject({
    content: 'Continue here',
    mode: 'continue',
    chatSessionId: expect.any(Number),
  });
  await expect(page.getByTestId('waiting')).toContainText('Continue here');
  await page.reload();
  await expect(page.getByTestId('message-text')).toHaveText(['Archive 1', 'Archive 2']);
  await expect(page.getByTestId('waiting')).toContainText('Continue here');
});

test('rename persists and deleting one session leaves the other intact', async ({ page }) => {
  await setup(page);
  const history = page.getByTestId('session-history');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await history.click();
  await button('Session-Optionen').last().click();
  await button('Umbenennen').click();
  await page.getByRole('textbox', { name: 'Titel' }).fill('Reiseplanung');
  await button('Speichern').click();
  const rows = page.getByTestId('session-row');
  await expect(rows.last()).toContainText('Reiseplanung');
  await page.reload();
  await history.click();
  await expect(rows.last()).toContainText('Reiseplanung');
  await button('Session-Optionen').last().click();
  await button('Löschen').click();
  await expect(rows).toHaveCount(2);
  await button('Session löschen').click();
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await expect(page.getByTestId('message')).toHaveCount(4);
});

test('a notification link selects the originating session even after a pause', async ({ page }) => {
  const id = await setup(page);
  await page.goto('/agents/' + id + '?request=' + id + '-archive-0');
  await expect(page.getByTestId('message-text')).toHaveText(['Archive 1', 'Archive 2']);
});
