import { describe, expect, it, mock } from 'bun:test';
import { LAUNCHER_CLIENT_ERROR, type LauncherClient } from '@taube-bot/platform/launcher-client';
import { useFakeLauncher } from '@taube-bot/platform/launcher-client/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { monitorLauncher } from './launcher-health';

const PERIOD_MS = 30_000;
const timeout = { ok: false, code: LAUNCHER_CLIENT_ERROR.timeout } as const;
const unavailable = { ok: false, code: LAUNCHER_CLIENT_ERROR.unreachable } as const;
const healthy = {
  ok: true,
  value: { memTotalBytes: 8192, agentBudgetBytes: 4096, cpus: 2 },
} as const;

function fixture(host: LauncherClient['host']) {
  const clock = createManualClock(new Date(0));
  const lines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => lines.push(line) });
  const notify = mock(() => undefined);
  const stop = monitorLauncher({ launcher: { host }, clock, logger, notify });
  return { clock, lines, notify, stop };
}

describe('§14.3 launcher health', () => {
  it('reports an outage once, recovers and reports a new one', async () => {
    const results = [healthy, timeout, unavailable, healthy, unavailable];
    const host = mock(async () => results.shift() ?? healthy);
    const { clock, notify, lines, stop } = fixture(host);
    expect(host).not.toHaveBeenCalled();
    for (const count of [0, 1, 1, 1, 2]) {
      clock.advance(PERIOD_MS);
      await Promise.resolve();
      expect(notify).toHaveBeenCalledTimes(count);
    }
    expect(notify).toHaveBeenCalledWith({ kind: 'launcherFailed' });
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain(timeout.code);
    expect(lines[1]).toContain('recovered');
    stop();
    clock.advance(PERIOD_MS);
    expect(host).toHaveBeenCalledTimes(5);
  });
  it('reports even the first failed probe', async () => {
    const { clock, notify } = fixture(async () => unavailable);
    clock.advance(PERIOD_MS);
    await Promise.resolve();
    expect(notify).toHaveBeenCalledTimes(1);
  });
  it('never overlaps checks or delivers a stale result after stop', async () => {
    const pending = Promise.withResolvers<typeof timeout>();
    const host = mock(() => pending.promise);
    const { clock, notify, stop } = fixture(host);
    clock.advance(3 * PERIOD_MS);
    expect(host).toHaveBeenCalledTimes(1);
    stop();
    pending.resolve(timeout);
    await Promise.resolve();
    clock.advance(PERIOD_MS);
    expect(host).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('§14.3 launcher HTTP timeout', () => {
  const start = useFakeLauncher();

  it('authenticates, alerts on a stalled response and logs no credential', async () => {
    const clock = createManualClock(new Date(0));
    const received = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<Response>();
    const alerted = Promise.withResolvers<void>();
    const { client, fake } = start(
      {
        host: () => {
          received.resolve();
          return gate.promise;
        },
      },
      { clock },
    );
    const lines: string[] = [];
    const logger = createLogger({ level: 'info', clock, write: (line) => lines.push(line) });
    const stop = monitorLauncher({
      launcher: client,
      clock,
      logger,
      notify: () => alerted.resolve(),
    });
    try {
      clock.advance(PERIOD_MS);
      await received.promise;
      clock.advance(PERIOD_MS);
      await alerted.promise;
      expect(fake.calls.map((call) => call.operation)).toEqual(['host']);
      expect(lines[0]).toContain(timeout.code);
      expect(lines[0]).not.toContain(fake.secret);
    } finally {
      stop();
      gate.resolve(new Response());
    }
  });
});
