import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SETUP_ABORT_GRACE_MS, SETUP_TIME_LIMIT_MS } from '@taube-bot/agents/contracts';
import {
  createSetupRunsTest,
  removeSetupRunsTest,
  settle,
  startInput,
  type SetupRunsTest,
} from './setup-runs-test-setup';

let test: SetupRunsTest;

beforeEach(() => {
  test = createSetupRunsTest();
});

afterEach(() => removeSetupRunsTest(test));

/** Mira's script hangs; Otto's setup waits for the one slot. */
async function hangingAndWaiting() {
  const [mira, otto] = [test.createAgent('Mira'), test.createAgent('Otto')];
  const hanging = test.setupRuns.run(startInput(mira));
  const waiting = test.setupRuns.run(startInput(otto));
  await settle();
  return { hanging, waiting };
}

/** Whether a promise has settled after pending callbacks ran. */
async function isSettled(promise: Promise<unknown>): Promise<boolean> {
  let done = false;
  void promise.then(() => (done = true));
  await settle();
  return done;
}

async function finishOtto<Value>(waiting: Promise<Value>): Promise<Value> {
  await settle();
  test.runs[1]?.finish(0);
  await settle();
  test.runs[2]?.finish(0);
  return waiting;
}

describe('one setup script at a time', () => {
  it('§3.4: setup runs of two agents run one after another', async () => {
    const { hanging, waiting } = await hangingAndWaiting();

    expect(test.kindsRun()).toEqual(['mira:global']);
    test.runs[0]?.finish(0);
    await settle();
    expect(test.kindsRun()).toEqual(['mira:global', 'otto:global']);
    test.runs[1]?.finish(0);
    await settle();
    test.runs[2]?.finish(0);
    await settle();
    test.runs[3]?.finish(0);

    expect([await hanging, await waiting]).toEqual([
      { ok: true, value: { ran: ['global', 'agent'] } },
      { ok: true, value: { ran: ['global', 'agent'] } },
    ]);
  });

  it('§3.4: aborts a script after 15 min and frees the slot once it has ended', async () => {
    const { hanging, waiting } = await hangingAndWaiting();

    test.setup.clock.advance(SETUP_TIME_LIMIT_MS - 1);
    expect(test.runs[0]?.signal.aborted).toBe(false);
    test.setup.clock.advance(1);
    expect(test.runs[0]?.signal.aborted).toBe(true);
    expect(test.kindsRun()).toEqual(['mira:global']);
    test.runs[0]?.finish(137);

    expect(await hanging).toEqual({ ok: false, code: 'agents.setup-timed-out' });
    expect((await finishOtto(waiting)).ok).toBe(true);
  });

  it('§3.4: a script that ignores the abort fails the setup and keeps the slot until it ends', async () => {
    const { hanging, waiting } = await hangingAndWaiting();
    test.setup.clock.advance(SETUP_TIME_LIMIT_MS);
    test.setup.clock.advance(SETUP_ABORT_GRACE_MS - 1);
    expect(await isSettled(hanging)).toBe(false);

    test.setup.clock.advance(1);

    expect(await hanging).toEqual({ ok: false, code: 'agents.setup-timed-out' });
    await settle();
    expect(test.kindsRun()).toEqual(['mira:global']);
    test.runs[0]?.finish(137);
    expect((await finishOtto(waiting)).ok).toBe(true);
  });

  it('§3.4: a setup that waits for the slot ends at once when its start is aborted', async () => {
    const [mira, otto] = [test.createAgent('Mira'), test.createAgent('Otto')];
    const hanging = test.setupRuns.run(startInput(mira));
    const abort = new AbortController();
    const waiting = test.setupRuns.run(startInput(otto, { signal: abort.signal }));
    await settle();

    abort.abort();

    expect(await isSettled(waiting)).toBe(true);
    expect(await waiting).toEqual({ ok: false, code: 'agents.setup-failed' });
    test.runs[0]?.finish(0);
    await settle();
    test.runs[1]?.finish(0);
    expect((await hanging).ok).toBe(true);
    expect(test.kindsRun()).toEqual(['mira:global', 'mira:agent']);
  });
});
