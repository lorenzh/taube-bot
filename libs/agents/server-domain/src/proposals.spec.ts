import { afterEach, beforeEach, expect, it } from 'bun:test';
import { ProposalChange } from '@taube-bot/agents/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import {
  createAgentsTestSetup,
  removeAgentsTestSetup,
  type AgentsTestSetup,
} from './agents-test-setup';
import { openProposals } from './proposals';

let env: AgentsTestSetup;
beforeEach(() => {
  env = createAgentsTestSetup();
  env.service.ensureTaube();
});
afterEach(() => removeAgentsTestSetup(env));
function setup() {
  const alerts: string[] = [];
  const decisions: string[] = [];
  const reopen = () =>
    openProposals({
      ...env,
      agents: env.service,
      notify: (name) => alerts.push(name),
      record: (row) => decisions.push(row.line),
    });
  return { proposals: reopen(), alerts, decisions, reopen };
}
const taube = AgentId.parse('taube');
const other = AgentId.parse('writer');
const create = ProposalChange.parse({
  action: 'agents-create',
  fields: { name: 'Writer', backend: 'codex' },
});
it('§4.3: waiting changes survive restarts, are applied once and reported only to Taube', async () => {
  const { proposals, alerts, decisions, reopen } = setup();
  const { id } = proposals.submit(create);
  expect(alerts).toEqual(['Writer']);
  expect(env.service.get(other).ok).toBe(false);
  env.clock.advance(400 * 86400000);
  const again = reopen();
  expect(again.list()).toMatchObject([{ id, change: create }]);
  expect(await again.decide(id, 'accepted')).toBe(true);
  expect(await proposals.decide(id, 'rejected')).toBe(false);
  expect(env.service.get(other).ok).toBe(true);
  expect(decisions).toHaveLength(1);
  expect(again.report(other)).toBeUndefined();
  const report = again.report(taube);
  expect(report?.text).toContain('#1');
  expect(reopen().report(taube)?.text).toBe(report?.text);
  report?.delivered();
  expect(again.report(taube)).toBeUndefined();
});
it('§4.3: rejected updates and failed operations do not change agents; a delete cannot race a rejection', async () => {
  const { proposals, decisions } = setup();
  const submit = (value: unknown) => proposals.submit(ProposalChange.parse(value)).id;
  const update = submit({ action: 'agents-update', agentId: other, fields: { name: 'Another' } });
  expect(await proposals.decide(update, 'accepted')).toBe(false);
  expect(decisions).toEqual([]);
  await proposals.decide(submit(create), 'accepted');
  await proposals.decide(update, 'rejected');
  expect(env.service.get(other)).toMatchObject({ value: { name: 'Writer' } });
  const id = submit({ action: 'agents-delete', agentId: other });
  expect(
    await Promise.all([proposals.decide(id, 'accepted'), proposals.decide(id, 'rejected')]),
  ).toEqual([true, false]);
  expect(env.service.get(other).ok).toBe(false);
  expect(decisions).toHaveLength(3);
});
it('§4.3: global content is stored only after acceptance and new reports survive an earlier acknowledgement', async () => {
  const { proposals, reopen } = setup();
  for (const action of ['global-setup', 'global-instructions']) {
    const { id } = proposals.submit(ProposalChange.parse({ action, text: 'sample' }));
    const previous = proposals.report(taube);
    await proposals.decide(id, 'accepted');
    previous?.delivered();
  }
  expect(reopen().globals()).toEqual({ instruction: 'sample', setupScript: 'sample' });
  expect(proposals.report(taube)?.text).toContain('#2');
  expect(proposals.report(taube)?.text).not.toContain('#1');
});

it('§6: a failed audit write rolls the SQLite decision and mutation back together', async () => {
  const proposals = openProposals({
    ...env,
    agents: env.service,
    notify: () => undefined,
    record: () => {
      throw Error('audit failed');
    },
  });
  const change = ProposalChange.parse({ action: 'global-instructions', text: 'not saved' });
  const { id } = proposals.submit(change);
  await expect(proposals.decide(id, 'accepted')).rejects.toThrow('audit failed');
  expect(proposals.globals().instruction).toBe('');
  expect(proposals.list()).toHaveLength(1);
});
