import { createAgent, seedProposals, selectLatest } from './support/chat-data';
import { expect, test } from './support/signed-in';

test('§4.3: only the Taube chat shows proposals, acceptance applies the change, rejection leaves a system line', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Agents' })).toBeVisible();
  const other = await createAgent(page, 'Peer');
  const name = 'Proposed ' + Date.now().toString(36);
  const [create, setup] = seedProposals(name);
  await page.goto('/agents/' + other.id);
  await expect(page.getByTestId('chat-title')).toHaveText(other.name);
  await expect(page.getByTestId('proposal')).toHaveCount(0);
  await page.goto('/agents/taube');
  const cards = page.getByTestId('proposal');
  const change = page.locator('[data-testid="proposal"][data-id="' + create + '"]');
  await expect(change).toBeVisible();
  await change.getByTestId('accept-proposal').click();
  await expect(change).toHaveCount(0);
  const second = cards.filter({ hasText: 'echo proposal-test ' + name });
  await second.getByTestId('reject-proposal').click();
  await expect(second).toHaveCount(0);
  await page.reload();
  await selectLatest(page);
  await expect(
    page
      .getByTestId('notice')
      .filter({ hasText: 'Proposal #' + create + ' (agents-create): accepted.' }),
  ).toBeVisible();
  await expect(
    page
      .getByTestId('notice')
      .filter({ hasText: 'Proposal #' + setup + ' (global-setup): rejected.' }),
  ).toBeVisible();
  await page.goto('/');
  await expect(page.getByText(name, { exact: true })).toBeVisible();
});

test('§4.3: the owner edits global files without a pending proposal', async ({ page }) => {
  await page.goto('/settings?area=server');
  await page.getByTestId('global-toggle').click();
  const instruction = page.getByTestId('global-instruction');
  const previous = await instruction.inputValue();
  await instruction.fill('Report concisely.');
  await page.getByTestId('save-globals').click();
  await expect(page.getByTestId('globals-saved')).toBeVisible();
  await page.reload();
  await page.getByTestId('global-toggle').click();
  await expect(instruction).toHaveValue('Report concisely.');
  await instruction.fill(previous);
  await page.getByTestId('save-globals').click();
  await expect(page.getByTestId('globals-saved')).toBeVisible();
});
