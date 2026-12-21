import { afterEach, describe, expect, it } from 'bun:test';
import { createLauncherClient } from '@taube-bot/platform/launcher-client';
import {
  jsonResponse,
  startFakeLauncher,
  type FakeLauncher,
} from '@taube-bot/platform/launcher-client/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { createHostMemory } from './host-memory';

const GIB = 1024 ** 3;
const clock = createManualClock(new Date('2026-12-21T09:00:00.000Z'));
const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function hostMemory(handlers: Parameters<typeof startFakeLauncher>[0] | undefined) {
  const lines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => lines.push(line) });
  let fake: FakeLauncher | undefined;
  if (handlers !== undefined) {
    fake = startFakeLauncher(handlers);
    const started = fake;
    cleanups.push(() => started.stop());
  }
  const launcher =
    fake === undefined
      ? undefined
      : createLauncherClient({ baseUrl: fake.url, secret: fake.secret, clock });
  return { read: createHostMemory(launcher, logger), lines, secret: fake?.secret };
}

describe('host memory', () => {
  it('§8.4: reads MemTotal from the launcher', async () => {
    const { read } = hostMemory({
      host: () => jsonResponse({ memTotalBytes: 8 * GIB, agentBudgetBytes: 6 * GIB, cpus: 4 }),
    });

    expect(await read()).toBe(8 * GIB);
  });

  it('is unknown, with a log line, when the launcher fails', async () => {
    const { read, lines, secret } = hostMemory({
      host: () => jsonResponse({ code: 'launcher.docker-failed' }, 502),
    });

    expect(await read()).toBeUndefined();
    expect(lines.join('\n')).toContain('the launcher did not answer');
    expect(lines.join('\n')).not.toContain(secret ?? 'x');
  });

  it('is unknown without a launcher (development, E2E)', async () => {
    expect(await hostMemory(undefined).read()).toBeUndefined();
  });
});
