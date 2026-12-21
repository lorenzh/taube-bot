import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { AGENT_SCRIPT_MAX_BYTES, SETUP_SCRIPT_MAX_BYTES } from '@taube-bot/agents/contracts';
import { createLogger } from '@taube-bot/platform/server-kit';
import { rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { openSetupRuns } from './setup-runs';
import {
  createSetupRunsTest,
  removeSetupRunsTest,
  startInput,
  type SetupRunsTest,
} from './setup-runs-test-setup';

let test: SetupRunsTest;

beforeEach(() => {
  test = createSetupRunsTest();
});

afterEach(() => removeSetupRunsTest(test));

const createAgent = (name: string) => test.createAgent(name);
const runSetup = (...args: Parameters<SetupRunsTest['runSetup']>) => test.runSetup(...args);
const kindsRun = () => test.kindsRun();
const scriptPath = (id: Parameters<SetupRunsTest['scriptPath']>[0]) => test.scriptPath(id);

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
    expect(test.runs).toHaveLength(2);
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
      db: test.setup.db,
      dataDir: test.setup.dataDir,
      runner: { run: () => Promise.reject(new Error('launcher unreachable')) },
      clock: test.setup.clock,
      logger: createLogger({ level: 'error', clock: test.setup.clock, write: () => undefined }),
    });

    expect(await failing.run(startInput(mira))).toEqual({ ok: false, code: 'agents.setup-failed' });
  });

  it('§3.4: an agent script over 1 MiB fails the setup without running', async () => {
    const mira = createAgent('Mira');
    await runSetup(startInput(mira));
    writeFileSync(scriptPath(mira), 'a'.repeat(AGENT_SCRIPT_MAX_BYTES + 1));

    expect(await runSetup(startInput(mira), [])).toEqual({
      ok: false,
      code: 'agents.setup-script-too-large',
    });
    expect(test.runs).toHaveLength(2);
  });

  it('§9.1: an agent deleted while its setup runs ends the setup without a saved hash', async () => {
    const mira = createAgent('Mira');
    const running = test.setupRuns.run(startInput(mira));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await test.setup.service.delete(mira);
    test.runs[0]?.finish(0);

    expect(await running).toEqual({ ok: false, code: 'agents.not-found' });
  });
});
