import type { ExecOperations } from '@taube-bot/platform/launcher-client';
import {
  agentContainerName,
  containerTarget,
  execIdFor,
  LAUNCHER_ERROR,
  type ContainerName,
  type ExecRequest,
} from '@taube-bot/platform/launcher-contracts';
import { createTaubeClient, WORKSPACE_DIR, type TaubeClient } from '@taube-bot/platform/taube';
import { err, ok, type AgentId } from '@taube-bot/shared/contracts';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { localArgv } from './local-argv';
import {
  createContainer,
  ECHO_TARGET,
  scenarioTarget,
  type LocalContainer,
  type Scenario,
} from './local-container';
import { killExec, spawnExec } from './local-exec';
import { signalMarked } from './marked-processes';
import { BUN, TAUBE_CLI } from './taube-package';

export interface LocalTaubeOptions {
  /** Scenarios of the test adapter by name; `route(name)` sends new dispatches to one. */
  readonly scenarios?: Readonly<Record<string, Scenario>>;
}

/** The real Taube CLI behind the launcher client's `exec`, one folder per agent container. */
export interface LocalTaube {
  readonly launcher: ExecOperations;
  /** The server's Taube client on this launcher. */
  readonly client: TaubeClient;
  /** New dispatches go to the scenario's target; without a name to the echo target. */
  route(scenario?: string): void;
  /** Kills every process of the container at once, as a hard container stop does. */
  killContainer(agentId: AgentId): Promise<void>;
  close(): Promise<void>;
}

const SANDBOX_ENV = 'TAUBE_BOT_TEST_SANDBOX';

/** `/workspace` and the folders below it, in the container's workspace folder. */
function localCwd(container: LocalContainer, cwd: string | undefined) {
  if (cwd === undefined || !cwd.startsWith(WORKSPACE_DIR)) return container.workspace;
  return container.workspace + cwd.slice(WORKSPACE_DIR.length);
}

/** The containers by name, each created on its first exec. */
function containerStore(root: string, scenarios: Readonly<Record<string, Scenario>>) {
  const sandbox = { name: SANDBOX_ENV, value: randomUUID() };
  const containers = new Map<ContainerName, Promise<LocalContainer>>();
  return {
    sandbox,
    containerOf(name: ContainerName) {
      const known = containers.get(name);
      if (known !== undefined) return known;
      const created = createContainer(join(root, name), scenarios, sandbox);
      containers.set(name, created);
      return created;
    },
  };
}

type Containers = ReturnType<typeof containerStore>;

/** The launcher's exec operations on local processes; `target()` is the current test target. */
function localLauncher(containers: Containers, target: () => string): ExecOperations {
  async function exec(name: ContainerName, request: ExecRequest, signal?: AbortSignal) {
    if (containerTarget(name).kind !== 'agent') return err(LAUNCHER_ERROR.containerNotFound);
    const container = await containers.containerOf(name);
    const places = { taube: [BUN, TAUBE_CLI], workspace: container.workspace, target: target() };
    const command = {
      execId: execIdFor(name, randomUUID()),
      argv: localArgv(request.argv, places),
      cwd: localCwd(container, request.cwd),
      env: { ...container.env, ...request.env },
      stdin: request.stdin,
    };
    return ok(spawnExec(command, signal));
  }
  return {
    exec: (name, request, { signal } = {}) => exec(name, request, signal),
    input: async () => err(LAUNCHER_ERROR.execNotFound),
    kill: killExec,
  };
}

/**
 * Starts the harness of spec §13 without Docker: the server's Taube calls run the pinned
 * Taube CLI as local processes with the test adapter `taube-test-acp`. Linux only (`/proc`).
 */
export async function startLocalTaube(options: LocalTaubeOptions = {}): Promise<LocalTaube> {
  const root = await mkdtemp(join(tmpdir(), 'taube-bot-local-taube-'));
  const containers = containerStore(root, options.scenarios ?? {});
  let target = ECHO_TARGET;
  const launcher = localLauncher(containers, () => target);
  const agentContainer = (agentId: AgentId) => containers.containerOf(agentContainerName(agentId));
  return {
    launcher,
    client: createTaubeClient(launcher),
    route: (scenario) => {
      target = scenario === undefined ? ECHO_TARGET : scenarioTarget(scenario);
    },
    killContainer: async (agentId) => {
      await signalMarked((await agentContainer(agentId)).marker, 'SIGKILL');
    },
    close: async () => {
      await signalMarked(containers.sandbox, 'SIGKILL');
      await rm(root, { recursive: true, force: true });
    },
  };
}
