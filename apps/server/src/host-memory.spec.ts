import { afterEach, describe, expect, it } from 'bun:test';
import {
  jsonResponse,
  startFakeLauncher,
  type FakeLauncher,
} from '@taube-bot/platform/launcher-client/testing';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHostMemory } from './host-memory';

const GIB = 1024 ** 3;
const clock = createManualClock(new Date('2026-12-21T09:00:00.000Z'));
const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function secretsDir(secret: string | undefined): string {
  const dir = mkdtempSync(join(tmpdir(), 'taube-bot-secrets-'));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  if (secret !== undefined) writeFileSync(join(dir, 'launcher.secret'), `${secret}\n`);
  return dir;
}

function fakeLauncher(handlers: Parameters<typeof startFakeLauncher>[0]): FakeLauncher {
  const fake = startFakeLauncher(handlers);
  cleanups.push(() => fake.stop());
  return fake;
}

function hostMemory(launcher: FakeLauncher, withSecret = true) {
  const lines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => lines.push(line) });
  const read = createHostMemory({
    launcherUrl: launcher.url,
    secretsDir: secretsDir(withSecret ? launcher.secret : undefined),
    clock,
    logger,
  });
  return { read, lines };
}

describe('host memory', () => {
  it('§8.4: reads MemTotal from the launcher', async () => {
    const launcher = fakeLauncher({
      host: () => jsonResponse({ memTotalBytes: 8 * GIB, agentBudgetBytes: 6 * GIB, cpus: 4 }),
    });

    expect(await hostMemory(launcher).read()).toBe(8 * GIB);
  });

  it('is unknown, with a log line, when the launcher fails or there is no secret', async () => {
    const failing = fakeLauncher({
      host: () => jsonResponse({ code: 'launcher.docker-failed' }, 502),
    });
    const down = hostMemory(failing);
    const noSecret = hostMemory(failing, false);

    expect(await down.read()).toBeUndefined();
    expect(await noSecret.read()).toBeUndefined();
    expect(down.lines.join('\n')).toContain('the launcher did not answer');
    expect(noSecret.lines.join('\n')).toContain('no launcher secret');
    expect(`${down.lines}${noSecret.lines}`).not.toContain(failing.secret);
  });
});
