import { describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { RUNTIME_ERROR } from '@taube-bot/runtime/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { createAgentMutex } from './agent-mutex';

const MIRA = AgentId.parse('mira');
/** Lets every pending promise callback run. */
const settle = () => new Promise((resolve) => setImmediate(resolve));
const OTTO = AgentId.parse('otto');

/** A task that runs until the test lets it finish. */
function heldTask(log: string[], name: string) {
  let finish: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => (finish = resolve));
  const task = async () => {
    log.push(`${name} start`);
    await finished;
    log.push(`${name} end`);
    return name;
  };
  return { task, finish: () => finish() };
}

describe('createAgentMutex', () => {
  it('§2.3: a start that arrives during a stop of the same agent runs after it', async () => {
    const mutex = createAgentMutex(createManualClock(new Date()));
    const log: string[] = [];
    const stop = heldTask(log, 'stop');
    const start = heldTask(log, 'start');

    const stopped = mutex.run(MIRA, stop.task);
    const started = mutex.run(MIRA, start.task);
    await settle();
    expect(log).toEqual(['stop start']);
    stop.finish();
    start.finish();

    expect(await stopped).toEqual({ ok: true, value: 'stop' });
    expect(await started).toEqual({ ok: true, value: 'start' });
    expect(log).toEqual(['stop start', 'stop end', 'start start', 'start end']);
  });

  it('§2.3: operations of different agents do not wait for each other', async () => {
    const mutex = createAgentMutex(createManualClock(new Date()));
    const log: string[] = [];
    const mira = heldTask(log, 'mira');
    const otto = heldTask(log, 'otto');

    const miraDone = mutex.run(MIRA, mira.task);
    const ottoDone = mutex.run(OTTO, otto.task);
    await settle();

    expect(log).toEqual(['mira start', 'otto start']);
    mira.finish();
    otto.finish();
    await Promise.all([miraDone, ottoDone]);
  });

  it('§2.3: an operation runs after the one before it failed', async () => {
    const mutex = createAgentMutex(createManualClock(new Date()));

    const failed = mutex.run(MIRA, () => Promise.reject(new Error('launcher unreachable')));
    const next = mutex.run(MIRA, () => Promise.resolve('started'));

    await expect(failed).rejects.toThrow('launcher unreachable');
    expect(await next).toEqual({ ok: true, value: 'started' });
  });

  it('§2.3: gives up waiting after the timeout while a stop hangs, and never runs late', async () => {
    const clock = createManualClock(new Date());
    const mutex = createAgentMutex(clock);
    const log: string[] = [];
    const hangingStop = heldTask(log, 'stop');
    let lateStart = false;

    void mutex.run(MIRA, hangingStop.task);
    const start = mutex.run(MIRA, async () => (lateStart = true), { waitTimeoutMs: 60_000 });
    clock.advance(60_000);

    expect(await start).toEqual({ ok: false, code: RUNTIME_ERROR.lockTimeout });
    hangingStop.finish();
    await mutex.run(MIRA, () => Promise.resolve());
    expect(lateStart).toBe(false);
  });
});
