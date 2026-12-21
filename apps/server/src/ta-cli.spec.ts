// `ta` as a program against the real agent API routes: the contract between the two.
import { afterEach, describe, expect, it } from 'bun:test';
import { createAgentApiRoutes } from '@taube-bot/agent-api/server-api';
import {
  createTestAgentApi,
  MAIL,
  RESEARCH,
  TAUBE,
} from '@taube-bot/agent-api/server-domain/testing';
import type { MigrationOutcome } from '@taube-bot/platform/db';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import {
  CANARY,
  createTestVault,
  githubEntry,
  setValuesAsApp,
} from '@taube-bot/vault/server-domain/testing';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAgentApp } from './agent-app';

const TA_MAIN = join(import.meta.dir, '../../ta/src/main.ts');
const MIGRATED: MigrationOutcome = { ok: true, value: { applied: [], backupFile: null } };

let stop: (() => void) | undefined;
let folder: string | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
});

function startAgentApi() {
  const t = createTestAgentApi(createTestVault());
  const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
  const logger = createLogger({ level: 'error', clock, write: () => undefined });
  const routes = createAgentApiRoutes({ service: t.service, logger });
  const app = createAgentApp({ agentSubnet: undefined, migration: MIGRATED, routes });
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: app.fetch });
  stop = () => void server.stop(true);
  folder = mkdtempSync(join(tmpdir(), 'taube-bot-ta-'));
  return { t, url: `http://127.0.0.1:${server.port}`, folder };
}

type Started = ReturnType<typeof startAgentApi>;

/** Runs `ta` as the agent's container does: its token file, the server address. */
async function ta({ t, url, folder }: Started, agent: AgentId, ...args: string[]) {
  const tokenFile = join(folder, `token-${agent}`);
  // The file is read-only, as in the container, so a second call replaces it.
  rmSync(tokenFile, { force: true });
  writeFileSync(tokenFile, `${t.tokenOf(agent)}\n`, { mode: 0o400 });
  const process = Bun.spawn(['bun', TA_MAIN, ...args], {
    env: { PATH: Bun.env['PATH'] ?? '', TAUBE_BOT_API: url, TAUBE_BOT_TOKEN_FILE: tokenFile },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, errors] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
  ]);
  const exit = await process.exited;
  return { exit, errors, json: JSON.parse(out) as Record<string, unknown> };
}

const GITHUB = [
  '--name',
  'github',
  '--type',
  'cli-token',
  '--host',
  'github.com',
  '--program',
  'gh',
  '--secret-field',
  'pat',
];

describe('ta against the agent API', () => {
  it('§4.2: ta notify sends a push; the 31st within an hour fails with notify-limit', async () => {
    const started = startAgentApi();
    for (let sent = 0; sent < 30; sent += 1) started.t.service.notify(RESEARCH, { text: 'x' });

    const refused = await ta(started, RESEARCH, 'notify', 'one too many');
    const other = await ta(started, MAIL, 'notify', 'Build is green');

    expect(refused).toMatchObject({ exit: 1, json: { code: 'agent-api.notify-limit' } });
    expect(other).toMatchObject({ exit: 0, json: { sent: true, remaining: 29 } });
    expect(started.t.notifications.at(-1)).toMatchObject({ agentId: MAIL, text: 'Build is green' });
  });

  it('§4: an agent other than Taube gets forbidden on `ta agents create`', async () => {
    const started = startAgentApi();

    const result = await ta(started, RESEARCH, 'agents', 'create', '--json', '{}');

    expect(result).toMatchObject({ exit: 1, json: { code: 'agent-api.forbidden' } });
    expect(result.json['error']).toBe('not allowed: only the agent Taube may do this');
  });

  it('§4.2: Taube lists the agents and receives a proposal number', async () => {
    const started = startAgentApi();

    const listed = await ta(started, TAUBE, 'agents', 'list');
    const proposal = await ta(
      started,
      TAUBE,
      'agents',
      'create',
      '--json',
      '{"name":"Writer","backend":"codex"}',
    );

    expect(listed.exit).toBe(0);
    expect((listed.json['agents'] as { id: string }[]).map(({ id }) => id)).toEqual([
      'taube',
      'research',
      'mail',
    ]);
    expect(proposal).toMatchObject({ exit: 0, json: { id: 1 } });
  });

  it('§4.2: ta vault create, list and get; the user sees the request, no value shows anywhere', async () => {
    const started = startAgentApi();

    const created = await ta(started, RESEARCH, 'vault', 'create', ...GITHUB);
    const listed = await ta(started, RESEARCH, 'vault', 'list');
    const other = await ta(started, MAIL, 'vault', 'get', 'github');

    expect(created).toMatchObject({ exit: 0, json: { name: 'github', state: 'requested' } });
    expect(listed.json).toMatchObject({ entries: [{ name: 'github' }] });
    expect(other).toMatchObject({ exit: 1, json: { code: 'vault.not-found' } });
    expect(started.t.world.vault.user.list()).toMatchObject([
      { name: 'github', assignedTo: [RESEARCH] },
    ]);
  });

  it('§5.1: ta vault get after the user set a value shows the state, never the value', async () => {
    const started = startAgentApi();
    const entry = started.t.world.vault.user.create(githubEntry());
    if (!entry.ok) throw new Error(entry.code);
    started.t.world.vault.user.assign(entry.value.id, RESEARCH);
    setValuesAsApp(started.t.world.vault, entry.value.id, { pat: CANARY });

    const got = await ta(started, RESEARCH, 'vault', 'get', 'github');

    expect(got).toMatchObject({ exit: 0, json: { state: 'set' } });
    expect(JSON.stringify(got)).not.toContain(CANARY);
  });

  it('§6: ta vault calls of a turn are one audit event once the turn ends', async () => {
    const started = startAgentApi();
    await ta(started, RESEARCH, 'vault', 'create', ...GITHUB);
    const turn = started.t.startTurn(RESEARCH, 'req-3', 'session-3');
    await ta(started, RESEARCH, 'vault', 'list');
    await ta(started, RESEARCH, 'vault', 'get', 'github');

    started.t.endTurn(turn);

    const queried = started.t.world.audit
      .list({ limit: 20 })
      .events.filter(({ type }) => type === 'queried');
    expect(queried).toMatchObject([{ link: { kind: 'turn', turnId: 'req-3' } }]);
  });

  it('§8.2: a token that was revoked gets unauthorized', async () => {
    const started = startAgentApi();
    const before = await ta(started, RESEARCH, 'vault', 'list');
    started.t.revoke(RESEARCH);

    const after = await ta(started, RESEARCH, 'vault', 'list');

    expect(before.exit).toBe(0);
    expect(after).toMatchObject({ exit: 1, json: { code: 'agent-api.unauthorized' } });
  });
});
