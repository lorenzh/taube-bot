import { afterEach, beforeEach } from 'bun:test';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import { ContainerName } from '@taube-bot/platform/launcher-contracts';
import { createManualClock, type ManualClock } from '@taube-bot/platform/server-kit';
import { createRuntimeRepository } from '@taube-bot/runtime/server-data';
import type { AgentId } from '@taube-bot/shared/contracts';
import { createFakeHost, type FakeHost, type HostCall } from './control-test-host';
import {
  createControlTest,
  createTestClock,
  removeControlTest,
  restartControlTest,
  waitFor,
  type ControlTest,
} from './control-test-setup';

/** Shared setup of the restart reconcile's specs (spec §2.4). */

export const MIRA_CONTAINER = ContainerName.parse('agent-mira');
export const ENSURE = {
  role: 'agent',
  limits: { memoryBytes: 3 * 1024 ** 3, cpus: 2 },
  timezone: 'UTC',
} as const;

/** The fake launcher of a spec (`useFakeLauncher()`), which only spec files may import. */
type StartFake = (handlers: FakeHost['handlers']) => {
  readonly fake: { readonly calls: readonly { readonly operation: string }[] };
  readonly client: LauncherClient;
};

/** The parts of one test; `beforeEach` sets them anew, a restart replaces `test` and `clock`. */
export interface RestartTest {
  host: FakeHost;
  clock: ManualClock;
  fake: ReturnType<StartFake>['fake'];
  client: LauncherClient;
  test: ControlTest;
  /** The launcher's `status` fails while this is above zero. */
  statusRefusals: number;
  /** The launcher's `status` never answers while this is set. */
  statusHangs: boolean;
}

const r = {} as RestartTest;

/** Registers the hooks of a restart spec on its fake launcher and returns its parts. */
export function useRestartTest(startFake: StartFake): RestartTest {
  beforeEach(() => {
    r.host = createFakeHost();
    r.clock = createTestClock();
    r.statusRefusals = 0;
    r.statusHangs = false;
    const answerStatus = r.host.handlers['status'];
    const status = (call: HostCall): Response | Promise<Response> => {
      if (r.statusHangs) return new Promise<Response>(() => undefined);
      return r.statusRefusals-- > 0 || answerStatus === undefined
        ? Response.json({ code: 'launcher.docker-failed' }, { status: 500 })
        : answerStatus(call);
    };
    const setup = startFake({ ...r.host.handlers, status });
    r.fake = setup.fake;
    r.client = setup.client;
    r.test = createControlTest(r.client, r.clock);
    r.test.control.listen();
  });
  afterEach(() => removeControlTest(r.test));
  return r;
}

export function queueMessage(agentId: AgentId) {
  const entry = r.test.queue.enqueue({ agentId, kind: 'message', content: 'synthetic message' });
  if (!entry.ok) throw new Error(entry.code);
  r.test.control.dispatch(agentId, { type: 'entryQueued', kind: 'message' });
  return entry.value;
}

export const state = (agentId: AgentId) => r.test.control.status(agentId).state;
export const count = (operation: string) =>
  r.fake.calls.filter((call) => call.operation === operation).length;
export const storedRow = (agentId: AgentId) => createRuntimeRepository(r.test.db).find(agentId);

export async function working(name = 'Mira'): Promise<AgentId> {
  const agentId = r.test.createAgent(name);
  queueMessage(agentId);
  await waitFor(() => state(agentId) === 'working', `${name} working`);
  return agentId;
}

/** A turn ran and ended: its entry is done and the queue is empty. */
export async function ready(name = 'Mira'): Promise<AgentId> {
  const agentId = await working(name);
  const entry = r.test.queue.claimNext(agentId, { containerRunning: true });
  r.test.queue.markDone(entry?.requestId ?? ('' as never));
  r.test.control.dispatch(agentId, { type: 'turnEnded', nextEntry: null });
  return agentId;
}

/** Moves the clock on in steps of 1 s until `check` holds: a timer may be set only later. */
export function advanceUntil(check: () => boolean): Promise<void> {
  return waitFor(() => {
    if (check()) return true;
    r.clock.advance(1_000);
    return false;
  }, 'clock condition');
}

/**
 * The server process ends and a new one starts on the same data, with a clock of its own
 * that goes on from the old one: the old process's timers are gone.
 */
export function reopen(): Promise<void> {
  r.clock = createManualClock(r.clock.now());
  r.test = restartControlTest(r.test, r.client, r.clock);
  r.test.control.listen();
  return r.test.control.reconcile();
}
