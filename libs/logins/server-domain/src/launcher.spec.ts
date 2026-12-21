import { describe, expect, it } from 'bun:test';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import { createManualClock } from '@taube-bot/platform/server-kit';
import {
  useFakeLauncher,
  lines,
  streamResponse,
  jsonResponse,
  noContent,
} from '@taube-bot/platform/launcher-client/testing';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { openLogins } from './index';

describe('§11.7: launcher HTTP boundary', () => {
  const fakeLauncher = useFakeLauncher();
  it('closes a quiet device PTY and deletes its container at the deadline', async () => {
    const db = openMemoryDatabase();
    migrate(db, { migrationsFolder: join(import.meta.dir, '../../../../migrations') });
    const clock = createManualClock(new Date('2026-03-01T10:00:00.000Z'));
    const { client, fake } = fakeLauncher(
      {
        recreate: () => jsonResponse({ action: 'created', containerId: 'synthetic' }),
        start: noContent,
        remove: noContent,
        exec: () =>
          streamResponse(
            lines(
              { type: 'started', execId: 'login-codex.' + crypto.randomUUID() },
              {
                type: 'output',
                stream: 'stdout',
                data: 'https://auth.openai.com/codex/device\nABCD-12345\n',
              },
            ),
            { hold: true },
          ),
      },
      { clock },
    );
    const service = openLogins({
      db,
      clock,
      launcher: client,
      cipher: undefined,
      refresh: () => undefined,
    });
    const state = () => service.list().find((row) => row.backend === 'codex');
    await service.command({ action: 'start', backend: 'codex' });
    while (!state()?.session?.code) await Bun.sleep(5);
    expect(state()?.session?.code).toBe('ABCD-12345');
    clock.advance(600000);
    while (state()?.session) await Bun.sleep(5);
    expect(state()?.result).toBe('timeout');
    expect(fake.calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/containers/login-codex' });
    db.$client.close();
  });
});
