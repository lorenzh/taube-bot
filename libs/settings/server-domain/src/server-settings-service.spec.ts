import { beforeEach, describe, expect, it } from 'bun:test';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { RUNTIME_ERROR, type RuntimeSettings } from '@taube-bot/runtime/contracts/settings';
import { SETTINGS_ERROR, type SavedServerSettings } from '@taube-bot/settings/contracts';
import {
  createServerSettingsRepository,
  type ServerSettingsRepository,
} from '@taube-bot/settings/server-data';
import { openMigratedTestDatabase } from '@taube-bot/settings/server-data/testing';
import { createServerSettings, type ServerSettingsService } from './server-settings-service';

const GIB = 1024 ** 3;
// An 8 GB host: Docker reports a little less than the installed RAM (spec §8.4).
const HOST_BYTES = Math.floor(7.6 * GIB);
const NOW = new Date('2026-12-21T09:00:00.000Z');

interface Setup {
  service: ServerSettingsService;
  published: SavedServerSettings[];
  logLines: string[];
  host: { bytes: number | undefined; delay: Promise<void> | undefined };
  failNextSave: () => void;
  repository: ServerSettingsRepository;
}

function setup(): Setup {
  const clock = createManualClock(NOW);
  const logLines: string[] = [];
  const logger = createLogger({ level: 'info', clock, write: (line) => logLines.push(line) });
  const real = createServerSettingsRepository(openMigratedTestDatabase());
  let failing = false;
  const repository: ServerSettingsRepository = {
    read: real.read,
    save(values, updatedAt) {
      if (failing) {
        failing = false;
        throw new Error('database is locked');
      }
      return real.save(values, updatedAt);
    },
  };
  const published: SavedServerSettings[] = [];
  const host: Setup['host'] = { bytes: HOST_BYTES, delay: undefined };
  const service = createServerSettings({
    repository,
    clock,
    logger,
    hostMemoryBytes: async () => {
      await host.delay;
      return host.bytes;
    },
    publish: (settings) => published.push(settings),
  });
  return { service, published, logLines, host, repository, failNextSave: () => (failing = true) };
}

let ctx: Setup;
beforeEach(() => {
  ctx = setup();
});

describe('server settings', () => {
  it('§11.3: the defaults apply until the first save: 20 min, 2 containers, 3 GiB', async () => {
    expect(ctx.service.current()).toEqual({
      idleMinutes: 20,
      maxRunning: 2,
      memoryPerContainerMib: 3072,
    });
    const view = await ctx.service.view();
    expect(view.settings).toMatchObject({ revision: 0, updatedAt: null });
    expect(view.host).toEqual({ memTotalBytes: HOST_BYTES });
  });

  it('§11.3: a saved change is what current() returns at once and what the next start reads', async () => {
    const saved = await ctx.service.update({ idleMinutes: 45 });

    expect(saved.ok && saved.value.settings).toMatchObject({
      idleMinutes: 45,
      revision: 1,
      updatedAt: NOW.toISOString(),
    });
    expect(ctx.service.current().idleMinutes).toBe(45);
    expect(ctx.service.current().maxRunning).toBe(2);
  });

  it('§8.4, E72: refuses maxRunning × memory over the budget and saves nothing', async () => {
    // 8 GB host: budget 6 GiB. 2 × 3.5 GiB is 7 GiB.
    const refused = await ctx.service.update({ memoryPerContainerMib: 3584 });

    expect(refused).toEqual({ ok: false, code: RUNTIME_ERROR.memoryOverBudget });
    expect(ctx.service.current().memoryPerContainerMib).toBe(3072);
    expect(ctx.published).toEqual([]);
  });

  it('§8.4: 3.5 GiB fits with maxRunning 1, in one change; raising maxRunning again is refused', async () => {
    expect((await ctx.service.update({ maxRunning: 1, memoryPerContainerMib: 3584 })).ok).toBe(
      true,
    );

    const refused = await ctx.service.update({ maxRunning: 2 });

    expect(refused).toEqual({ ok: false, code: RUNTIME_ERROR.memoryOverBudget });
    expect(ctx.service.current()).toMatchObject({ maxRunning: 1, memoryPerContainerMib: 3584 });
  });

  it('§8.4: an absurd maxRunning does not fit any budget', async () => {
    const refused = await ctx.service.update({ maxRunning: 1_000_000 });

    expect(refused).toEqual({ ok: false, code: RUNTIME_ERROR.memoryOverBudget });
  });

  it('§8.4: without the host memory only the idle time changes', async () => {
    ctx.host.bytes = undefined;

    expect((await ctx.service.update({ idleMinutes: 10 })).ok).toBe(true);
    expect(await ctx.service.update({ maxRunning: 1 })).toEqual({
      ok: false,
      code: SETTINGS_ERROR.hostUnavailable,
    });
    expect((await ctx.service.view()).host).toBeNull();
  });

  it('E73: publishes a saved change once, with its revision, and nothing for a refused one', async () => {
    await ctx.service.update({ idleMinutes: 30 });
    await ctx.service.update({ memoryPerContainerMib: 3584 });
    await ctx.service.update({ idleMinutes: 30 });

    expect(ctx.published).toEqual([
      {
        idleMinutes: 30,
        maxRunning: 2,
        memoryPerContainerMib: 3072,
        revision: 1,
        updatedAt: NOW.toISOString(),
      },
    ]);
  });

  it('E73: two devices changing different fields at once both keep their change, in order', async () => {
    const slow = Promise.withResolvers<void>();
    ctx.host.delay = slow.promise;

    const memory = ctx.service.update({ maxRunning: 1, memoryPerContainerMib: 3584 });
    const idle = ctx.service.update({ idleMinutes: 90 });
    slow.resolve();
    await Promise.all([memory, idle]);

    expect(ctx.service.current()).toEqual({
      idleMinutes: 90,
      maxRunning: 1,
      memoryPerContainerMib: 3584,
    });
    expect(ctx.published.map((settings) => settings.revision)).toEqual([1, 2]);
  });

  it('a failed save is an error, not only a log line: nothing changes and nothing is published', async () => {
    ctx.failNextSave();

    const failed = await ctx.service.update({ idleMinutes: 60 });

    expect(failed).toEqual({ ok: false, code: SETTINGS_ERROR.saveFailed });
    expect(ctx.service.current().idleMinutes).toBe(20);
    expect(ctx.published).toEqual([]);
    expect(ctx.logLines.join('\n')).toContain('settings could not be saved');
    expect((await ctx.service.update({ idleMinutes: 60 })).ok).toBe(true);
  });

  it('tells listeners the runtime settings after a save; a failing listener or publish does not undo it', async () => {
    const heard: RuntimeSettings[] = [];
    const stop = ctx.service.onChange((settings) => heard.push(settings));
    ctx.service.onChange(() => {
      throw new Error('reevaluate failed');
    });

    const saved = await ctx.service.update({ idleMinutes: 15 });
    stop();
    await ctx.service.update({ idleMinutes: 25 });

    expect(saved.ok).toBe(true);
    expect(heard).toEqual([{ idleMinutes: 15, maxRunning: 2, memoryPerContainerMib: 3072 }]);
    expect(ctx.service.current().idleMinutes).toBe(25);
    expect(ctx.logLines.join('\n')).toContain('could not be announced');
  });

  it('keeps the saved values across a restart: a new service on the same database reads them', async () => {
    await ctx.service.update({ idleMinutes: 75 });

    const reopened = createServerSettings({
      repository: ctx.repository,
      clock: createManualClock(NOW),
      logger: createLogger({
        level: 'info',
        clock: createManualClock(NOW),
        write: () => undefined,
      }),
      hostMemoryBytes: async () => undefined,
      publish: () => undefined,
    });

    expect(reopened.current().idleMinutes).toBe(75);
  });
});
