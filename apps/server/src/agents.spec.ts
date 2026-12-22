import { agentNotifications } from './push';
import { startLogins } from './logins';
import { openAuditLog } from '@taube-bot/audit/server-domain';
import { startProposals } from './proposals';
import { afterEach, describe, expect, it } from 'bun:test';
import { createLogger, loadConfig, systemClock } from '@taube-bot/platform/server-kit';
import { openQueue } from '@taube-bot/queue/server-domain';
import { AgentId } from '@taube-bot/shared/contracts';
import type { MiddlewareHandler } from 'hono';
import { statSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startAgents } from './agents';
import { startDatabase } from './database';

const allowAll: MiddlewareHandler = (_c, next) => next();
let dataDir: string | undefined;

afterEach(() => {
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

function startServer() {
  const resets: AgentId[] = [];
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-server-'));
  const config = loadConfig({ TAUBE_BOT_DATA: dataDir });
  if (!config.ok) throw new Error(config.issues.join('\n'));
  const { db } = startDatabase({ ...config.value, clock: systemClock });
  const queue = openQueue({ db, clock: systemClock });
  const { service, routes, skillRoutes, skills } = startAgents({
    db,
    dataDir,
    clock: systemClock,
    logger: createLogger({ level: 'error', clock: systemClock, write: () => undefined }),
    guard: allowAll,
    isTurnRunning: () => false,
    startNewSession: (id) => resets.push(id),
    targets: () => [{ target: 'codex', models: ['synthetic'], efforts: ['high'] }],
  });
  service.onDelete(queue.onAgentDeleted);
  return { resets, db, queue, skillRoutes, skills, agents: routes, service, dir: dataDir };
}

describe('startAgents', () => {
  it('§9.1: Taube is there after the first start', async () => {
    const { db, agents } = startServer();

    const response = await agents.request('/');

    expect(await response.json()).toMatchObject([{ id: 'taube', workingMode: 'orchestrator' }]);
    db.$client.close();
  });

  it('§9.1: deleting an agent removes its queue entries', async () => {
    const { db, queue, agents } = startServer();
    await agents.request('/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Mira', backend: 'codex' }),
    });
    const mira = AgentId.parse('mira');
    queue.enqueue({ agentId: mira, kind: 'message', content: 'hello' });

    const response = await agents.request('/mira', { method: 'DELETE' });

    expect(response.ok).toBe(true);
    expect(queue.listWaiting(mira)).toEqual([]);
    db.$client.close();
  });
});

it('§4.3: confirms through authenticated app routes and writes the decision to audit and chat once', async () => {
  const { db, service } = startServer();
  const audit = openAuditLog({ db, clock: systemClock });
  const lines: string[] = [];
  const pushed: string[] = [];
  const { proposals, routes } = startProposals({
    db,
    agents: service,
    clock: systemClock,
    audit,
    guard: allowAll,
    notice: (line) => lines.push(line),
    notify: (event) => pushed.push(event.agentName),
  });
  const change = { action: 'global-instructions' as const, text: 'Write a short report.' };
  proposals.submit(change);
  expect(pushed).toEqual(['Taube']);
  expect((await routes.request('/1/accepted', { method: 'GET' })).status).toBe(404);
  expect((await routes.request('/1/accepted', { method: 'POST' })).status).toBe(200);
  expect((await routes.request('/1/rejected', { method: 'POST' })).status).toBe(409);
  expect(lines).toHaveLength(1);
  expect(audit.list({ limit: 5 }).events).toMatchObject([
    {
      type: 'proposal',
      actor: 'user',
      payload: { proposalId: 1, decision: 'accepted', content: JSON.stringify(change) },
    },
  ]);
  expect(proposals.globals().instruction).toBe(change.text);
  db.$client.close();
});

it('§4.3: refreshing login targets preserves the global instructions', async () => {
  const { db, service, dir } = startServer();
  const { proposals } = startProposals({
    db,
    agents: service,
    clock: systemClock,
    guard: allowAll,
    audit: openAuditLog({ db, clock: systemClock }),
    notice: () => undefined,
    notify: () => undefined,
  });
  const instruction = 'Write a short report.';
  proposals.save({ instruction, setupScript: '' });
  const notices: string[] = [];
  const logins = startLogins({
    db,
    agents: service,
    dataDir: dir,
    secretsDir: join(dir, 'secrets'),
    clock: systemClock,
    logger: createLogger({ level: 'error', clock: systemClock, write: () => undefined }),
    guard: allowAll,
    runtime: () => undefined,
    notify: (event) => notices.push(event.kind),
  });
  logins.answer(AgentId.parse('taube'), 'loginExpired');
  expect(notices).toEqual(['loginExpired']);
  expect(await Bun.file(join(dir, 'global', 'AGENTS.md')).text()).toContain(instruction);
  db.$client.close();
});

it('§9.1: PATCH resets the chat only on actual backend, model or effort changes', async () => {
  const { db, resets, agents, dir } = startServer();
  const patch = (fields: object) =>
    agents.request('/taube', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(fields),
    });
  const workspace = join(dir, 'workspaces', 'taube', 'AGENTS.md');
  expect((await patch({ workingMode: 'self', instruction: 'Report.' })).ok).toBe(true);
  expect(await Bun.file(workspace).text()).toBe('Report.');
  expect((await patch({ workingMode: 'orchestrator' })).ok).toBe(true);
  expect(await Bun.file(workspace).text()).toContain('Working mode: orchestrator');
  expect(resets).toHaveLength(0);

  const changes = [
    { backend: 'codex' },
    { model: 'synthetic' },
    { effort: 'high' },
    { effort: null },
    { model: null },
  ];
  for (const fields of changes) {
    const count = resets.length;
    expect((await patch(fields)).ok).toBe(true);
    expect((await patch(fields)).ok).toBe(true);
    expect(resets).toHaveLength(count + 1);
    expect(resets.at(-1)).toBe(AgentId.parse('taube'));
  }
  db.$client.close();
});

it('§9.1: a failed working mode write leaves the settings and session unchanged', () => {
  const { db, service, dir, resets } = startServer();
  const id = AgentId.parse('taube');
  mkdirSync(join(dir, 'workspaces', id, 'AGENTS.md'));
  const change = service.update(id, { workingMode: 'self', model: 'synthetic' });
  expect(change).toEqual({ ok: false, code: 'agents.file-write-failed' });
  expect(service.get(id)).toMatchObject({ value: { workingMode: 'orchestrator', model: null } });
  expect(resets).toHaveLength(0);
  db.$client.close();
});

it('§11.6: the automatic completion notification keeps the chat ID after a rename', () => {
  const { db, service } = startServer();
  const id = AgentId.parse('taube');
  service.update(id, { name: 'Renamed' });
  const events: unknown[] = [];
  agentNotifications(service, (event) => events.push(event))(id, 'finished');
  expect(events).toEqual([{ kind: 'finished', agentId: id, agentName: 'Renamed' }]);
  db.$client.close();
});

it('publishes global skills for new agents and guards owner changes through deletion', async () => {
  const { db, agents, dir, skills, skillRoutes } = startServer();
  const post = (value: unknown) =>
    skillRoutes.request('/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(value),
    });
  const name = 'trains';
  const content = '---\nname: trains\ndescription: Check schedules\n---\nCompare journeys.';
  const save = await post({ action: 'save', scope: '@global', name, content });
  expect(save.headers.get('cache-control')).toBe('no-store');
  expect(await save.json()).toEqual({});
  await agents.request('/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Mira', backend: 'codex' }),
  });
  const folder = join(dir, 'skills', 'mira', 'current');
  const file = join(folder, name, 'SKILL.md');
  expect(statSync(folder).mode & 0o005).toBe(0o005);
  expect(statSync(file).mode & 0o004).toBe(0o004);
  const { proposals } = await skills.tool('mira', { action: 'disable', name });
  const id = proposals?.[0]?.id;
  expect(id).toBeDefined();
  expect(existsSync(file)).toBeTrue();
  expect(await (await post({ action: 'approve', id })).json()).toEqual({});
  expect(existsSync(file)).toBeFalse();
  await agents.request('/mira', { method: 'DELETE' });
  expect((await skills.owner({ action: 'status', id })).proposals).toEqual([]);
  db.$client.close();
});
