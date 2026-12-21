import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { SessionRecord } from '@losoft/taube/contract';
import type { WaitedSession } from '@taube-bot/platform/taube';
import { startLocalTaube, type LocalTaube } from '@taube-bot/platform/taube-testing';
import type { RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { fakeDriver, newRequestId, realDriver, type Driver } from './parity-drivers';
import { eventually } from '../testing/real-chat-setup';
import { SLOW_SCENARIOS } from './real-helpers';

// Spec §13: the fake Taube of the chat's unit tests answers like the real Taube CLI
// (0.8.1-next.270 with `taube-test-acp`) in every case the chat relies on. Each case runs on
// both and compares what the chat reads, with IDs replaced by names.

let local: LocalTaube;

beforeAll(async () => {
  local = await startLocalTaube({ scenarios: SLOW_SCENARIOS });
});
afterAll(() => local.close());

type Names = Readonly<Record<string, string>>;

/** The value as JSON with every ID of `names` replaced by its name. */
function named(value: unknown, names: Names): unknown {
  let text = JSON.stringify(value) ?? 'null';
  for (const [id, name] of Object.entries(names)) text = text.replaceAll(id, name);
  return JSON.parse(text);
}

/** What the chat reads of a call's result: the value, or the failure Taube printed. */
function outcome(result: { ok: boolean }): unknown {
  if (result.ok) return { ok: true };
  const { code, exitCode, stderr, failureCode } = result as Record<string, unknown>;
  return { ok: false, code, exitCode, stderr, failureCode };
}

type AnyRecord = SessionRecord | WaitedSession;

/** The fields `sessions wait` adds to a record. */
const waitFields = (record: AnyRecord) => ({
  ...('turnNumber' in record ? { turnNumber: record.turnNumber } : {}),
  ...('result' in record ? { result: record.result } : {}),
});

/** What the chat and the reconcile read of a record; the time in an `error` is dropped. */
const recordView = (record: AnyRecord) => ({
  status: record.status,
  exitCode: record.exitCode,
  failure: record.failure?.code ?? null,
  error: record.error?.replace(/ since \S+\.$/, '.') ?? null,
  ...waitFields(record),
});

type Case = (driver: Driver, names: Record<string, string>) => Promise<unknown>;

/** Runs `check` on the fake and on the real Taube and gives both observations. */
async function onBoth(check: Case) {
  const observe = async (driver: Driver) => {
    const names: Record<string, string> = {};
    return named(await check(driver, names), names);
  };
  return { fake: await observe(fakeDriver()), real: await observe(realDriver(local)) };
}

const remember = (names: Record<string, string>, id: string, name: string) => {
  names[id] = name;
  return id;
};

function wait(driver: Driver, sessionId: TaubeSessionId) {
  return driver.taube.waitForSession({ agentId: driver.agentId, sessionId, signal: timeout() });
}

const timeout = () => AbortSignal.timeout(15_000);

async function waitedView(driver: Driver, sessionId: TaubeSessionId) {
  const waited = await wait(driver, sessionId);
  const [record] = waited.ok ? waited.value : [];
  return record === undefined ? outcome(waited) : recordView(record);
}

async function listed(driver: Driver, requestIds: readonly RequestId[], status?: string) {
  const list = await driver.taube.listSessions({
    agentId: driver.agentId,
    ...(status && { status }),
  });
  if (!list.ok) return outcome(list);
  const ours = list.value.filter((run) => requestIds.includes(run.requestId as RequestId));
  return ours.map((run) => ({ requestId: run.requestId, ...recordView(run) }));
}

type Watched = Awaited<ReturnType<Driver['taube']['watchDeltas']>> & { ok: true };

/** Reads the stream into `items`: the item types, `exit` with its code and stderr. */
async function collect(watched: Watched, items: unknown[]) {
  for await (const item of watched.value.items) {
    if (item.type === 'value') items.push(item.value.type);
    else items.push(item.type === 'exit' ? { exit: item.exitCode, stderr: item.stderr } : item);
  }
  return items;
}

/** The delta stream of a session; `during` runs once its first item arrived. */
async function streamOf(driver: Driver, sessionId: TaubeSessionId, during?: () => Promise<void>) {
  const watched = await driver.taube.watchDeltas({ agentId: driver.agentId, sessionId });
  if (!watched.ok) return outcome(watched);
  const items: unknown[] = [];
  const read = collect(watched, items);
  if (during !== undefined) {
    await eventually(() => items.length > 0);
    await during();
  }
  return read;
}

describe('the fake Taube answers like the real one', () => {
  it('§9.4: a follow-up with a request ID to a run that still runs is refused', async () => {
    const both = await onBoth(async (driver, names) => {
      const running = remember(names, await driver.running(newRequestId()), '<run>');
      const followUp = await driver.taube.dispatchFollowUp({
        agentId: driver.agentId,
        sessionId: running as TaubeSessionId,
        requestId: newRequestId(),
        prompt: 'More',
      });
      await driver.taube.stopSession({
        agentId: driver.agentId,
        sessionId: running as TaubeSessionId,
      });
      return outcome(followUp);
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({ ok: false, exitCode: 1 });
  });

  it('§10.2: the same request ID and job replay the receipt; another job is a conflict', async () => {
    const both = await onBoth(async (driver, names) => {
      const requestId = remember(names, newRequestId(), '<request>') as RequestId;
      const call = { agentId: driver.agentId, target: { backend: 'codex' } as const, requestId };
      const first = await driver.taube.dispatchNew({ ...call, prompt: 'A' });
      const again = await driver.taube.dispatchNew({ ...call, prompt: 'A' });
      const other = await driver.taube.dispatchNew({ ...call, prompt: 'B' });
      const sameRun = first.ok && again.ok && first.value.sessionId === again.value.sessionId;
      return { sameRun, other: outcome(other) };
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({
      sameRun: true,
      other: { exitCode: 1, failureCode: 'request_id_conflict' },
    });
  });

  it('§2.4: sessions list of the dispatcher and sessions wait report a completed run', async () => {
    const both = await onBoth(async (driver, names) => {
      const requestId = remember(names, newRequestId(), '<request>') as RequestId;
      const sessionId = await driver.completed(requestId, 'Hello');
      return { list: await listed(driver, [requestId]), wait: await waitedView(driver, sessionId) };
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({
      list: [{ status: 'completed', exitCode: 0 }],
      wait: { turnNumber: 1, result: { source: 'final', text: 'test-acp: Hello', turnNumber: 1 } },
    });
  });

  it('§9.4: a follow-up the adapter cannot load fails without a turn', async () => {
    const both = await onBoth(async (driver, names) => {
      const source = remember(names, await driver.completed(newRequestId(), 'Hello'), '<source>');
      const followUp = await driver.taube.dispatchFollowUp({
        agentId: driver.agentId,
        sessionId: source as TaubeSessionId,
        requestId: newRequestId(),
        prompt: 'More',
      });
      if (!followUp.ok) return outcome(followUp);
      const { resumedFromSessionId, sessionId } = followUp.value;
      return { resumedFromSessionId, wait: await waitedView(driver, sessionId) };
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({
      resumedFromSessionId: '<source>',
      wait: { status: 'failed', failure: 'load_unsupported', turnNumber: null, result: null },
    });
  });

  it('§10.2: a follow-up sent again with its request ID replays the receipt', async () => {
    const both = await onBoth(async (driver, names) => {
      const source = remember(names, await driver.completed(newRequestId(), 'Hello'), '<source>');
      const call = {
        agentId: driver.agentId,
        sessionId: source as TaubeSessionId,
        requestId: newRequestId(),
        prompt: 'More',
      };
      const first = await driver.taube.dispatchFollowUp(call);
      if (!first.ok) return outcome(first);
      remember(names, first.value.sessionId, '<follow-up>');
      const again = await driver.taube.dispatchFollowUp(call);
      return again.ok ? { sessionId: again.value.sessionId } : outcome(again);
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toEqual({ sessionId: '<follow-up>' });
  });

  it('§11: stop interrupts a running run; a second stop and a stop of an ended run are refused', async () => {
    const both = await onBoth(async (driver, names) => {
      const call = { agentId: driver.agentId };
      const running = remember(names, await driver.running(newRequestId()), '<run>');
      const done = remember(names, await driver.completed(newRequestId(), 'Hi'), '<done>');
      const stop = await driver.taube.stopSession({
        ...call,
        sessionId: running as TaubeSessionId,
      });
      const waited = await waitedView(driver, running as TaubeSessionId);
      const again = await driver.taube.stopSession({
        ...call,
        sessionId: running as TaubeSessionId,
      });
      const ended = await driver.taube.stopSession({ ...call, sessionId: done as TaubeSessionId });
      return {
        stop: stop.ok ? stop.value.status : outcome(stop),
        waited,
        again: outcome(again),
        ended: outcome(ended),
      };
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({
      stop: 'stopping',
      waited: { status: 'interrupted', exitCode: 130, failure: null, result: null },
      again: { ok: false, exitCode: 1 },
      ended: { ok: false, exitCode: 1 },
    });
  });

  it('§2.4: a run whose runner was killed is interrupted with owner_lost; a stop closes it', async () => {
    const both = await onBoth(async (driver, names) => {
      const requestId = remember(names, newRequestId(), '<request>') as RequestId;
      const running = remember(names, await driver.running(requestId), '<run>');
      await driver.killRunner(running as TaubeSessionId);
      const list = await listed(driver, [requestId]);
      const stop = await driver.taube.stopSession({
        agentId: driver.agentId,
        sessionId: running as TaubeSessionId,
      });
      return {
        list,
        stop: stop.ok ? stop.value.status : outcome(stop),
        running: await listed(driver, [requestId], 'running'),
      };
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({
      list: [{ status: 'interrupted', exitCode: 130, failure: 'owner_lost' }],
      stop: 'interrupted',
      running: [],
    });
  });

  it('§2.4: wait, watch and stop of an unknown session are refused', async () => {
    const both = await onBoth(async (driver, names) => {
      const sessionId = remember(names, '00000000-0000-4000-8000-000000000000', '<unknown>');
      const call = { agentId: driver.agentId, sessionId: sessionId as TaubeSessionId };
      return {
        wait: outcome(await wait(driver, sessionId as TaubeSessionId)),
        stop: outcome(await driver.taube.stopSession(call)),
        watch: await streamOf(driver, sessionId as TaubeSessionId),
      };
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toMatchObject({
      wait: { ok: false, exitCode: 1 },
      stop: { ok: false, exitCode: 1 },
      watch: [{ exit: 1 }],
    });
  });

  it('§9.4: the delta stream of an ended run gives its snapshot and status, then exits', async () => {
    const both = await onBoth(async (driver) =>
      streamOf(driver, await driver.completed(newRequestId(), 'Hello')),
    );

    expect(both.fake).toEqual(both.real);
    expect(both.real).toEqual(['snapshot', 'session', { exit: 0, stderr: '' }]);
  });

  it('§11: the delta stream of a live run ends with its status when the run is stopped', async () => {
    const both = await onBoth(async (driver) => {
      const sessionId = await driver.running(newRequestId());
      const items = await streamOf(driver, sessionId, async () => {
        await driver.taube.stopSession({ agentId: driver.agentId, sessionId });
      });
      return Array.isArray(items) ? items.slice(-2) : items;
    });

    expect(both.fake).toEqual(both.real);
    expect(both.real).toEqual(['session', { exit: 0, stderr: '' }]);
  });
});
