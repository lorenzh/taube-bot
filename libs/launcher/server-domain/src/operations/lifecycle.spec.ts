import { ContainerName } from '@taube-bot/platform/launcher-contracts';
import { afterEach, describe, expect, it } from 'bun:test';
import { rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import {
  GIB,
  inspected,
  launcherFixture,
  RESEARCH,
  stopFixture,
} from '../testing/launcher-fixture';

const ROLE = 'taube-bot.role';
const MEMORY = 'taube-bot.memory-bytes';

const summary = (name: string, role: string, state: string, memoryBytes: number) => ({
  Id: `c-${name}`,
  Names: [`/${name}`],
  State: state,
  Labels: { [ROLE]: role, [MEMORY]: String(memoryBytes) },
});

/** Docker with `agent-research` stopped (3 GiB) next to the given containers. */
function hostWith(others: ReturnType<typeof summary>[], researchBytes = 3 * GIB) {
  return {
    'GET /containers/agent-research/json': inspected(
      { [ROLE]: 'agent', [MEMORY]: String(researchBytes) },
      false,
    ),
    'GET /containers/json': { status: 200, json: others },
    'POST /containers/agent-research/start': { status: 204 },
  };
}

afterEach(stopFixture);

describe('start', () => {
  it('§8.4: starts an agent container that fits the budget next to the running ones', async () => {
    const { launcher, calls } = launcherFixture(
      hostWith([summary('agent-taube', 'taube', 'running', 3 * GIB)]),
    );

    expect(await launcher.start(RESEARCH)).toEqual({ ok: true, value: undefined });
    expect(calls()).toContain('POST /containers/agent-research/start');
  });

  it('§8.4: rejects a start that would exceed the agent budget, even when the server asks', async () => {
    const { launcher, calls } = launcherFixture(
      hostWith([summary('agent-taube', 'taube', 'running', 3 * GIB)], 3.5 * GIB),
    );

    expect(await launcher.start(RESEARCH)).toEqual({ ok: false, code: 'launcher.budget-exceeded' });
    expect(calls()).not.toContain('POST /containers/agent-research/start');
  });

  it('§8.4: login containers and stopped agents do not count towards the budget', async () => {
    const { launcher } = launcherFixture(
      hostWith([
        summary('agent-taube', 'taube', 'running', 3 * GIB),
        summary('agent-mail', 'agent', 'exited', 3 * GIB),
        summary('login-codex', 'login-codex', 'running', 1 * GIB),
      ]),
    );

    expect(await launcher.start(RESEARCH)).toEqual({ ok: true, value: undefined });
  });
});

describe('stop and remove', () => {
  it('§8.1: refuses to stop a container whose role label does not fit its name', async () => {
    const { launcher, calls } = launcherFixture({
      'GET /containers/agent-research/json': inspected({ [ROLE]: 'login-codex' }, true),
    });

    expect(await launcher.stop(RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.forbidden-container',
    });
    expect(await launcher.remove(RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.forbidden-container',
    });
    expect(calls().filter((call) => !call.startsWith('GET'))).toEqual([]);
  });

  it('§8.5: start refuses a home that became a symlink after the container was created', async () => {
    const { launcher, dataDir, calls } = launcherFixture(hostWith([]));
    rmSync(join(dataDir, 'homes', 'research'), { recursive: true });
    symlinkSync('/', join(dataDir, 'homes', 'research'));

    expect(await launcher.start(RESEARCH)).toEqual({ ok: false, code: 'launcher.mount-rejected' });
    expect(calls()).not.toContain('POST /containers/agent-research/start');
  });
});

describe('status and host', () => {
  it('§2.4: lists every agent-* and login-* container with its role and state', async () => {
    const { launcher, find } = launcherFixture({
      'GET /containers/json': {
        status: 200,
        json: [
          summary('agent-research', 'agent', 'running', 3 * GIB),
          summary('login-grok', 'login-grok', 'exited', 1 * GIB),
        ],
      },
    });

    expect(await launcher.status()).toEqual({
      ok: true,
      value: [
        {
          name: ContainerName.parse('agent-research'),
          role: 'agent',
          state: 'running',
          containerId: 'c-agent-research',
          memoryBytes: 3 * GIB,
        },
        {
          name: ContainerName.parse('login-grok'),
          role: 'login-grok',
          state: 'exited',
          containerId: 'c-login-grok',
          memoryBytes: 1 * GIB,
        },
      ],
    });
    expect(find('GET /containers/json')?.query.get('filters')).toBe('{"label":["taube-bot.role"]}');
  });

  it('§8.4: reports MemTotal and the agent budget of the host', async () => {
    const { launcher } = launcherFixture({});

    expect(await launcher.host()).toEqual({
      ok: true,
      value: { memTotalBytes: 8 * GIB, agentBudgetBytes: 6 * GIB, cpus: 4 },
    });
  });
});
