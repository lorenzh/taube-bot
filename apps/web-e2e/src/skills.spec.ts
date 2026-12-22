import { createAgent } from './support/chat-data';
import { expect, test } from './support/signed-in';

test.use({ serviceWorkers: 'block' });

test('global skills are inherited and can be disabled for one agent', async ({ page }) => {
  await page.goto('/settings?area=server');
  const agent = await createAgent(page, 'Skills');
  const name = 'trip-' + Date.now().toString(36);
  const action = (label: string) => page.getByRole('button', { name: label, exact: true });
  await page.getByRole('link', { name: 'Globale Skills' }).click();
  await action('Skill erstellen').click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page
    .getByLabel('SKILL.md', { exact: true })
    .fill('---\nname: ' + name + '\ndescription: Check train times\n---\n\nPrefer direct trains.');
  await action('Speichern').click();
  const skill = page.locator('ta-skill-item').filter({ hasText: name });
  await expect(skill).toContainText('Check train times');
  await page.goto('/agents/' + agent.id + '/settings');
  await page.getByRole('link', { name: 'Skills', exact: true }).click();
  await expect(skill).toContainText('Global');
  await skill.locator('summary').first().click();
  await skill.getByRole('button', { name: 'Deaktivieren' }).click();
  await expect(skill).toContainText('Inaktiv');
  await page.goto('/skills');
  await skill.locator('summary').first().click();
  await skill.getByRole('button', { name: 'Dateien' }).click();
  await expect(skill).toContainText('Prefer direct trains.');
  await skill.getByRole('button', { name: 'Entfernen', exact: true }).click();
  await action('Endgültig entfernen').click();
  await expect(skill).toHaveCount(0);
});

test('a chat proposal shows target and source and waits for an explicit decision', async ({
  page,
}) => {
  await page.goto('/');
  const agent = await createAgent(page, 'Proposal');
  const proposal = {
    id: 12,
    scope: agent.id,
    agentId: agent.id,
    action: 'install',
    status: 'pending',
    name: 'travel',
    source: 'example/travel',
    ref: 'a'.repeat(40),
    createdAt: new Date().toISOString(),
  };
  const actions: string[] = [];
  await page.route('**/api/skills', async (route) => {
    const command = route.request().postDataJSON() as { action: string };
    actions.push(command.action);
    await route.fulfill({ json: { proposals: actions.includes('reject') ? [] : [proposal] } });
  });
  await page.goto('/agents/' + agent.id);
  const panel = page.locator('ta-skill-proposals');
  await panel.locator('summary').first().click();
  await expect(panel).toContainText(proposal.source);
  await expect(panel).toContainText(agent.id);
  expect(actions).not.toContain('approve');
  await panel.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(panel.locator('summary')).toHaveCount(0);
  expect(actions).toContain('reject');
});

test('imports install only selected skills pinned to the inspected revision', async ({ page }) => {
  const source = 'example/travel';
  const ref = 'b'.repeat(40);
  const hits = ['train', 'bus', 'bike'].map((name) => ({
    name,
    source,
    ref,
    description: 'Travel by ' + name,
  }));
  const installed: unknown[] = [];
  await page.route('**/api/skills', async (route) => {
    const body = route.request().postDataJSON() as { action: string };
    if (body.action === 'install') installed.push(body);
    await route.fulfill({ json: body.action === 'inspect' ? { hits } : {} });
  });
  await page.goto('/skills');
  await page.getByRole('button', { name: 'Skills finden' }).click();
  await page.getByLabel('GitHub-Repository oder npx-Befehl').fill('npx skills add ' + source);
  await page.getByRole('button', { name: 'Prüfen' }).click();
  await page.getByRole('checkbox', { name: /train/ }).check();
  await page.getByRole('checkbox', { name: /bike/ }).check();
  expect(installed).toHaveLength(0);
  await page.getByRole('button', { name: /Installieren \(2\)/ }).click();
  await expect(page.getByText('Installiert', { exact: true })).toHaveCount(2);
  expect(installed).toEqual(
    ['train', 'bike'].map((name) => ({ action: 'install', scope: '@global', name, source, ref })),
  );
});
