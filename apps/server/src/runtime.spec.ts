import { describe, expect, it } from 'bun:test';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import { openMemoryDatabase } from '@taube-bot/platform/db';
import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import type { QueueService } from '@taube-bot/queue/server-domain';
import type { openContainerControl } from '@taube-bot/runtime/server-domain';
import { openServerSettings } from '@taube-bot/settings/server-domain';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import { startRuntime } from './runtime';

const MIGRATIONS = join(import.meta.dir, '../../../migrations');
const GIB = 1024 ** 3;

function setup() {
  const clock = createManualClock(new Date('2026-12-21T09:00:00.000Z'));
  const logger = createLogger({ level: 'error', clock, write: () => undefined });
  const db = openMemoryDatabase();
  migrate(db, { migrationsFolder: MIGRATIONS });
  const settings = openServerSettings({
    db,
    clock,
    logger,
    hostMemoryBytes: async () => Math.floor(7.6 * GIB),
    publish: () => undefined,
  });
  const seen = { reevaluations: 0, settingsPort: undefined as (() => unknown) | undefined };
  const openControl = ((setupOptions: { settings: () => unknown }) => {
    seen.settingsPort = setupOptions.settings;
    return {
      reevaluate: () => void (seen.reevaluations += 1),
      listen: () => undefined,
      close: () => undefined,
    };
  }) as unknown as typeof openContainerControl;
  startRuntime({
    db,
    dataDir: '/unused',
    launcher: {} as LauncherClient,
    agents: {} as AgentsService,
    queue: {} as QueueService,
    settings,
    clock,
    logger,
    openControl,
    onEffect: () => undefined,
    onStatusChange: () => undefined,
  });
  return { settings, seen };
}

describe('server settings in the container control', () => {
  it('§8.4, E72: the control reads the saved idle time and memory, not the defaults', async () => {
    const { settings, seen } = setup();
    expect(seen.settingsPort?.()).toMatchObject({ idleMinutes: 20, memoryPerContainerMib: 3072 });

    const saved = await settings.update({ idleMinutes: 45, memoryPerContainerMib: 2560 });

    expect(saved.ok).toBe(true);
    expect(seen.settingsPort?.()).toMatchObject({ idleMinutes: 45, memoryPerContainerMib: 2560 });
  });

  it('§2.4: a saved change makes the control re-evaluate, a no-op change does not', async () => {
    const { settings, seen } = setup();

    await settings.update({ idleMinutes: 30 });
    await settings.update({ idleMinutes: 30 });
    await settings.update({ maxRunning: 1 });

    expect(seen.reevaluations).toBe(2);
  });

  it('§8.4: a change the budget refuses does not reach the control', async () => {
    const { settings, seen } = setup();

    const refused = await settings.update({ maxRunning: 9 });

    expect(refused.ok).toBe(false);
    expect(seen.reevaluations).toBe(0);
    expect(seen.settingsPort?.()).toMatchObject({ maxRunning: 2 });
  });
});
