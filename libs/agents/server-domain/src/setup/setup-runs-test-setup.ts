// Test helpers: setup runs on a migrated database with a runner that ends when the test says so.
import { CreateAgentInput } from '@taube-bot/agents/contracts';
import { createLogger } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import { join } from 'node:path';
import {
  createAgentsTestSetup,
  removeAgentsTestSetup,
  type AgentsTestSetup,
} from '../agents-test-setup';
import type { SetupRun, SetupRunner } from './setup-runner';
import { openSetupRuns, type SetupInput, type SetupRuns } from './setup-runs';

export interface PendingRun extends SetupRun {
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
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

export interface SetupRunsTest {
  readonly setup: AgentsTestSetup;
  readonly runs: PendingRun[];
  readonly setupRuns: SetupRuns;
  createAgent(name: string): AgentId;
  /** Runs a setup and finishes each script with the given exit codes, in order. */
  runSetup(input: SetupInput, exitCodes?: readonly number[]): Promise<unknown>;
  kindsRun(): string[];
  scriptPath(id: AgentId): string;
}

export function startInput(agentId: AgentId, change: Partial<SetupInput> = {}): SetupInput {
  return {
    agentId,
    imageId: 'sha256:1111',
    containerId: 'c0ffee01',
    globalScript: 'apt-get install -y jq\n',
    ...change,
  };
}

export function createSetupRunsTest(): SetupRunsTest {
  const setup = createAgentsTestSetup();
  const runner = createPendingRunner();
  const setupRuns = openSetupRuns({
    db: setup.db,
    dataDir: setup.dataDir,
    runner,
    clock: setup.clock,
    logger: createLogger({ level: 'error', clock: setup.clock, write: () => undefined }),
  });
  return {
    setup,
    runs: runner.runs,
    setupRuns,
    createAgent(name) {
      const input = { name, backend: 'codex', setupScript: 'pip install synthetic-tool\n' };
      const created = setup.service.create(CreateAgentInput.parse(input));
      if (!created.ok) throw new Error(created.code);
      return created.value.id;
    },
    async runSetup(input, exitCodes = [0, 0]) {
      const result = setupRuns.run(input);
      for (const exitCode of exitCodes) {
        await settle();
        runner.runs.at(-1)?.finish(exitCode);
      }
      return result;
    },
    kindsRun: () => runner.runs.map(({ agentId, kind }) => `${agentId}:${kind}`),
    scriptPath: (id) => join(setup.dataDir, 'workspaces', id, 'setup.sh'),
  };
}

export function removeSetupRunsTest({ setup }: SetupRunsTest): void {
  removeAgentsTestSetup(setup);
}
