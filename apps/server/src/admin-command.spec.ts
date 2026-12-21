import { afterEach, describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runAdminCommand } from './admin-command';

const NOW = new Date('2026-03-01T10:00:00.000Z');
let dataDir: string | undefined;

afterEach(() => {
  if (dataDir !== undefined) rmSync(dataDir, { recursive: true, force: true });
});

function run(args: string[]) {
  dataDir = mkdtempSync(join(tmpdir(), 'taube-bot-admin-'));
  const out: string[] = [];
  const exitCode = runAdminCommand(args, {
    env: { TAUBE_BOT_DATA: dataDir },
    clock: createManualClock(NOW),
    write: (line) => out.push(line),
  });
  return { exitCode, out };
}

describe('runAdminCommand', () => {
  it('§11.4: setup-token prints a fresh setup token that is valid for 30 min', () => {
    const { exitCode, out } = run(['setup-token']);

    expect(exitCode).toBe(0);
    expect(out[0]).toMatch(/^Setup token: [\w-]{32,}$/);
    expect(out[1]).toBe('Valid until 2026-03-01T10:30:00.000Z (UTC), once.');
  });

  it('§11.4: names the commands for an unknown one', () => {
    const { exitCode, out } = run(['passwd']);

    expect(exitCode).toBe(2);
    expect(out).toEqual(['Usage: taube-bot-admin setup-token']);
  });
});
