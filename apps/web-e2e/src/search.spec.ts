import { expect, test } from './support/signed-in';
import { createAgent, seedChat } from './support/chat-data';

test('§11.2: opens the matching message in its conversation', async ({ page }) => {
  const agent = await createAgent(page, 'Library');
  const createdAt = '2026-03-01T10:00:00Z';
  seedChat(agent.id, [
    {
      startedAt: createdAt,
      closed: true,
      messages: [
        { role: 'user', text: 'When do we meet?', createdAt },
        { role: 'agent', text: 'Wednesday in Copenhagen', createdAt },
      ],
    },
  ]);
  await page.getByRole('link', { name: 'Suche' }).click();
  await page.getByRole('searchbox').fill('Copenhagen');
  await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  await page
    .getByRole('button', { name: new RegExp(agent.name) })
    .first()
    .click();
  await expect(page.getByText('When do we meet?')).toBeVisible();
  await expect(page.getByText('Wednesday in Copenhagen')).toBeVisible();
  await page.getByRole('button', { name: 'Zurück zu den Treffern' }).click();
  await expect(page.getByRole('searchbox')).toHaveValue('Copenhagen');
});
