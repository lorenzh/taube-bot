import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Marker } from './marked-processes';
import { BUN, TAUBE_CLI, TEST_ADAPTER } from './taube-package';

/** A `taube-test-acp` scenario (Taube's test adapter guide): steps the adapter plays in order. */
export interface Scenario {
  readonly sessionEntryPoint?: 'load' | 'resume';
  readonly rejectMcp?: boolean;
  readonly steps: readonly Readonly<Record<string, unknown>>[];
}

/** The target that answers every prompt with `test-acp: <prompt>`. */
export const ECHO_TARGET = 'taube-bot-echo';

/** Target of a named scenario. */
export const scenarioTarget = (name: string): string => `taube-bot-${name}`;

/** Marks every process of one container, so a hard stop reaches the detached runs too. */
export const CONTAINER_ENV = 'TAUBE_BOT_TEST_CONTAINER';

/** What stands in for an agent container: its own home, Taube home and workspace. */
export interface LocalContainer {
  readonly workspace: string;
  /** The environment of every command, like the container's: no caller of this machine. */
  readonly env: Readonly<Record<string, string>>;
  readonly marker: Marker;
}

interface CliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs the Taube CLI in the container and reads it to its end. */
async function runCli(
  container: LocalContainer,
  args: readonly string[],
  stdin?: string,
): Promise<CliResult> {
  const child = Bun.spawn([BUN, TAUBE_CLI, ...args], {
    cwd: container.workspace,
    env: { ...container.env },
    stdin: stdin === undefined ? 'ignore' : new Blob([stdin]),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, stdout, stderr };
}

async function registerTarget(container: LocalContainer, id: string, scenario?: string) {
  const extra = scenario === undefined ? [] : ['--scenario', scenario];
  const added = await runCli(container, [
    'registry',
    'add',
    id,
    '--argv',
    BUN,
    TEST_ADAPTER,
    ...extra,
  ]);
  if (added.exitCode !== 0) throw new Error(`registering ${id} failed: ${added.stderr}`);
}

/**
 * A fresh container folder under `root` with the echo target and one target per scenario.
 * Only the folder of Bun and the system folders are on `PATH`, so no adapter or caller of
 * this machine leaks in.
 */
export async function createContainer(
  root: string,
  scenarios: Readonly<Record<string, Scenario>>,
  sandbox: Marker,
): Promise<LocalContainer> {
  const home = join(root, 'home');
  const workspace = join(root, 'workspace');
  await Promise.all([mkdir(home, { recursive: true }), mkdir(workspace, { recursive: true })]);
  const marker = { name: CONTAINER_ENV, value: randomUUID() };
  const env = {
    PATH: `${dirname(BUN)}:/usr/local/bin:/usr/bin:/bin`,
    HOME: home,
    LOSOFT_TAUBE_HOME: join(home, '.taube'),
    [marker.name]: marker.value,
    [sandbox.name]: sandbox.value,
  };
  const container = { workspace, env, marker };
  await registerTarget(container, ECHO_TARGET);
  for (const [name, scenario] of Object.entries(scenarios)) {
    const file = join(root, `${name}.scenario.json`);
    await writeFile(file, JSON.stringify(scenario));
    await registerTarget(container, scenarioTarget(name), file);
  }
  return container;
}
