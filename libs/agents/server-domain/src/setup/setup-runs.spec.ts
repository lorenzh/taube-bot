import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import {
  CreateAgentInput,
  SETUP_SCRIPT_MAX_BYTES,
  SETUP_TIME_LIMIT_MS,
} from '@taube-bot/agents/contracts';
import { createLogger } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createAgentsTestSetup,
  removeAgentsTestSetup,
  type AgentsTestSetup,
} from '../agents-test-setup';
import type { SetupRun, SetupRunner } from './setup-runner';
import { openSetupRuns, type SetupInput, type SetupRuns } from './setup-runs';

interface PendingRun extends SetupRun {
  finish(exitCode: number): void;
}

/** A launcher `exec` that ends only when the test says so. */
function createPendingRunner(): SetupRunner & { readonly runs: PendingRun[] } {
  const runs: PendingRun[] = [];
  return {
    runs,
    run: (run) =>
      new Promise((resolve) => runs.push({ ...run, finish: (exitCode) => resolve({ exitCode }) })),
  };
}

/** Lets promise callbacks run, so a waiting setup can reach the runner. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let setup: AgentsTestSetup;
let runner: ReturnType<typeof createPendingRunner>;
let setupRuns: SetupRuns;

beforeEach(() => {
  setup = createAgentsTestSetup();
  runner = createPendingRunner();
  setupRuns = openSetupRuns({
    db: setup.db,
    dataDir: setup.dataDir,
    runner,
    clock: setup.clock,
    logger: createLogger({ level: 'error', clock: setup.clock, write: () => undefined }),
  });
});

afterEach(() => removeAgentsTestSetup(setup));

function createAgent(name: string): AgentId {
  const created = setup.service.create(
    CreateAgentInput.parse({ name, backend: 'codex', setupScript: 'pip install synthetic-tool\n' }),
  );
  if (!created.ok) throw new Error(created.code);
  return created.value.id;
}

function startInput(agentId: AgentId, change: Partial<SetupInput> = {}): SetupInput {
  return {
    agentId,
    imageId: 'sha256:1111',
    containerId: 'c0ffee01',
    globalScript: 'apt-get install -y jq\n',
    ...change,
  };
}

/** Runs a setup and finishes each script with the given exit codes, in order. */
async function runSetup(input: SetupInput, exitCodes: readonly number[] = [0, 0]) {
  const result = setupRuns.run(input);
  for (const exitCode of exitCodes) {
    await settle();
    runner.runs.at(-1)?.finish(exitCode);
  }
  return result;
}

const scriptPath = (id: AgentId) => join(setup.dataDir, 'workspaces', id, 'setup.sh');

const kindsRun = () => runner.runs.map(({ agentId, kind }) => `${agentId}:${kind}`);

describe('setup runs', () => {
  it('§3.4: a new container runs the global script first, then the agent script', async () => {
    const mira = createAgent('Mira');

    expect(await runSetup(startInput(mira))).toEqual({
      ok: true,
      value: { ran: ['global', 'agent'] },
    });
    expect(kindsRun()).toEqual(['mira:global', 'mira:agent']);
  });

  it('§3.4: the next start of the same container with the same scripts runs none', async () => {
    const mira = createAgent('Mira');
    await runSetup(startInput(mira));

    expect(await runSetup(startInput(mira), [])).toEqual({ ok: true, value: { ran: [] } });
    expect(runner.runs).toHaveLength(2);
  });

  it('§3.4: a script the agent changed itself runs again, only that one', async () => {
    const mira = createAgent('Mira');
    await runSetup(startInput(mira));
    writeFileSync(scriptPath(mira), 'pip install other\n');

    const result = await runSetup(startInput(mira), [0]);

    expect(result).toEqual({ ok: true, value: { ran: ['agent'] } });
  });

  it('§3.4: a script the agent made larger than 16 KB still runs', async () => {
    const mira = createAgent('Mira');
    await runSetup(startInput(mira));
    writeFileSync(scriptPath(mira), `# ${'synthetic '.repeat(SETUP_SCRIPT_MAX_BYTES / 10)}\n`);

    expect(await runSetup(startInput(mira), [0])).toEqual({ ok: true, value: { ran: ['agent'] } });
  });

  it('§3.4: a link the agent put at setup.sh runs once', async () => {
    const mira = createAgent('Mira');
    await runSetup(startInput(mira));
    rmSync(scriptPath(mira));
    symlinkSync('/root/tools/setup.sh', scriptPath(mira));

    expect(await runSetup(startInput(mira), [0])).toEqual({ ok: true, value: { ran: ['agent'] } });
    expect(await runSetup(startInput(mira), [])).toEqual({ ok: true, value: { ran: [] } });
  });

  it('§3: after a new image both scripts run exactly once', async () => {
    const mira = createAgent('Mira');
    await runSetup(startInput(mira));
    const newImage = startInput(mira, { imageId: 'sha256:2222', containerId: 'c0ffee02' });

    await runSetup(newImage);
    await runSetup(newImage, []);

    expect(kindsRun()).toEqual(['mira:global', 'mira:agent', 'mira:global', 'mira:agent']);
  });

  it('§3.4: a failed global script stops the setup and runs again at the next start', async () => {
    const mira = createAgent('Mira');

    expect(await runSetup(startInput(mira), [1])).toEqual({
      ok: false,
      code: 'agents.setup-failed',
    });
    expect(await runSetup(startInput(mira))).toEqual({
      ok: true,
      value: { ran: ['global', 'agent'] },
    });
  });

  it('§3.4: a script that cannot run fails the setup', async () => {
    const mira = createAgent('Mira');
    const failing = openSetupRuns({
      db: setup.db,
      dataDir: setup.dataDir,
      runner: { run: () => Promise.reject(new Error('launcher unreachable')) },
      clock: setup.clock,
      logger: createLogger({ level: 'error', clock: setup.clock, write: () => undefined }),
    });

    expect(await failing.run(startInput(mira))).toEqual({ ok: false, code: 'agents.setup-failed' });
  });

  it('§3.4: setup runs of two agents run one after another', async () => {
    const [mira, otto] = [createAgent('Mira'), createAgent('Otto')];
    const first = setupRuns.run(startInput(mira));
    const second = setupRuns.run(startInput(otto));
    await settle();

    expect(kindsRun()).toEqual(['mira:global']);
    runner.runs[0]?.finish(0);
    await settle();
    expect(kindsRun()).toEqual(['mira:global', 'otto:global']);
    runner.runs[1]?.finish(0);
    await settle();
    runner.runs[2]?.finish(0);
    await settle();
    runner.runs[3]?.finish(0);

    expect([await first, await second]).toEqual([
      { ok: true, value: { ran: ['global', 'agent'] } },
      { ok: true, value: { ran: ['global', 'agent'] } },
    ]);
  });

  it('§3.4: stops a script after 15 min and lets the next setup run', async () => {
    const [mira, otto] = [createAgent('Mira'), createAgent('Otto')];
    const hanging = setupRuns.run(startInput(mira));
    const waiting = setupRuns.run(startInput(otto));
    await settle();

    setup.clock.advance(SETUP_TIME_LIMIT_MS - 1);
    await settle();
    expect(runner.runs[0]?.signal.aborted).toBe(false);
    setup.clock.advance(1);

    expect(await hanging).toEqual({ ok: false, code: 'agents.setup-timed-out' });
    expect(runner.runs[0]?.signal.aborted).toBe(true);
    await settle();
    expect(kindsRun()).toEqual(['mira:global', 'otto:global']);
    runner.runs[1]?.finish(0);
    await settle();
    runner.runs[2]?.finish(0);
    expect((await waiting).ok).toBe(true);
  });
});
