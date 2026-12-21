// Fixtures for the `vault run` specs: a runner on a test vault and a launcher client, the
// input as `ta vault run` sends it, and a reader for the frames. Synthetic data only.
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import { createLogger } from '@taube-bot/platform/server-kit';
import type { AgentId, Result, VaultEntryId } from '@taube-bot/shared/contracts';
import {
  VAULT_RUN_LIMITS,
  type VaultRunFrame,
  type VaultRunInput,
} from '@taube-bot/vault/contracts';
import { createVaultRunner, type VaultRunner, type VaultRunStream } from '../run/vault-runner';
import { CANARY, githubEntry, RESEARCH, setValuesAsApp, type TestVault } from './index';

export interface TestRunner {
  readonly runner: VaultRunner;
  /** Every log line the runner wrote. */
  readonly logged: string[];
  /** `started:<agent>` and `ended:<agent>` as the container control got them. */
  readonly runtime: string[];
}

export function createTestRunner(
  t: TestVault,
  launcher: Pick<LauncherClient, 'exec'> | undefined,
  killWaitMs = 1_000,
): TestRunner {
  const logged: string[] = [];
  const runtime: string[] = [];
  const logger = createLogger({
    level: 'debug',
    clock: t.clock,
    write: (line) => logged.push(line),
  });
  const runner = createVaultRunner({
    vault: t.vault,
    audit: t.audit,
    launcher,
    clock: t.clock,
    logger,
    onRunStarted: (agentId) => runtime.push(`started:${agentId}`),
    onRunEnded: (agentId) => runtime.push(`ended:${agentId}`),
    killWaitMs,
  });
  return { runner, logged, runtime };
}

/** The entry `github` with `pat` set to the canary, assigned to `research`. */
export function githubWithCanary(
  t: TestVault,
  overrides: Parameters<typeof githubEntry>[0] = {},
): VaultEntryId {
  const entry = t.vault.user.create(githubEntry(overrides));
  if (!entry.ok) throw new Error(entry.code);
  setValuesAsApp(t.vault, entry.value.id, { pat: CANARY });
  t.vault.user.assign(entry.value.id, RESEARCH);
  return entry.value.id;
}

/** `vault run --env GH_TOKEN=github.pat -- <argv>` from `/workspace`. */
export function runInput(argv: string[], overrides: Partial<VaultRunInput> = {}): VaultRunInput {
  return {
    argv,
    cwd: '/workspace',
    env: [{ variable: 'GH_TOKEN', entry: 'github', field: 'pat' }],
    stdin: null,
    forwardedEnv: { LANG: 'C.UTF-8' },
    timeoutSeconds: VAULT_RUN_LIMITS.defaultTimeoutSeconds,
    dispatcher: null,
    ...overrides,
  };
}

/** The request of `research` without a running turn. */
export const requestOf = (input: VaultRunInput, agentId: AgentId = RESEARCH) => ({
  agentId,
  input,
  link: null,
});

export async function collect(frames: AsyncIterable<VaultRunFrame>): Promise<VaultRunFrame[]> {
  const seen: VaultRunFrame[] = [];
  for await (const frame of frames) seen.push(frame);
  return seen;
}

/** The stream of a run that must start; throws with the code otherwise. */
export function started(result: Result<VaultRunStream, string>): VaultRunStream {
  if (!result.ok) throw new Error(`vault run refused: ${result.code}`);
  return result.value;
}

/** stdout and stderr as the agent sees them. */
export function outputOf(frames: readonly VaultRunFrame[]): string {
  return frames.map((frame) => (frame.type === 'output' ? frame.data : '')).join('');
}

export { CANARY };

/** Waits until `check` holds, for at most two seconds of real time. */
export async function eventually(check: () => boolean): Promise<void> {
  for (let waited = 0; !check(); waited += 5) {
    if (waited > 2_000) throw new Error('condition not reached');
    await Bun.sleep(5);
  }
}
