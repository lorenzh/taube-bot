import {
  checkMemoryBudget,
  RuntimeSettings,
  type RUNTIME_ERROR,
} from '@taube-bot/runtime/contracts/settings';
import {
  SETTINGS_ERROR,
  type SavedServerSettings,
  type ServerSettingsChange,
  type ServerSettingsView,
} from '@taube-bot/settings/contracts';
import type { ServerSettingsRepository, ServerSettingsRow } from '@taube-bot/settings/server-data';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { createAnnouncer, type ChangeListener } from './announcer';
import { createSerialRunner } from './one-at-a-time';

export type UpdateError =
  | typeof SETTINGS_ERROR.hostUnavailable
  | typeof SETTINGS_ERROR.saveFailed
  | typeof RUNTIME_ERROR.memoryOverBudget
  | typeof RUNTIME_ERROR.invalidMemoryInput;

export interface ServerSettingsDependencies {
  readonly repository: ServerSettingsRepository;
  readonly clock: Clock;
  readonly logger: Logger;
  /**
   * Docker's `MemTotal` in bytes, from the launcher (spec §8.4); `undefined` when it cannot be
   * told. The port bounds its own wait: a change of the memory settings waits for it.
   */
  hostMemoryBytes(): Promise<number | undefined>;
  /** Tells every open device about a saved change (`settings.changed`, spec §11.3). */
  publish(settings: SavedServerSettings): void;
}

/**
 * The server settings (spec §11.3): one set for all devices, kept in the database. Other
 * domains read them through `current()` and `onChange()`; the app reads and changes them
 * through `view()` and `update()`.
 */
export interface ServerSettingsService {
  /**
   * The values the container runtime reads (idle time, `maxRunning`, memory per container),
   * fresh at every call: the defaults until the first save. It is the `settings` port of the
   * container control, and the chat reads its start configuration from it.
   */
  current(): RuntimeSettings;
  view(): Promise<ServerSettingsView>;
  /**
   * Saves a change and sends it to every device. A change of `maxRunning` or of the memory only
   * saves when `maxRunning` × memory fits the agent budget (spec §8.4, E72). Changes run one
   * after another, each on what the one before saved, so two devices changing different
   * fields both keep their change.
   */
  update(change: ServerSettingsChange): Promise<Result<ServerSettingsView, UpdateError>>;
  /** Calls the listener after every saved change, e.g. `control.reevaluate()`; returns its remover. */
  onChange(listener: ChangeListener): () => void;
}

function toRuntime(row: ServerSettingsRow | undefined): RuntimeSettings {
  if (row === undefined) return RuntimeSettings.parse({});
  const { idleMinutes, maxRunning, memoryPerContainerMib } = row;
  return RuntimeSettings.parse({ idleMinutes, maxRunning, memoryPerContainerMib });
}

function toSaved(
  runtime: RuntimeSettings,
  row: ServerSettingsRow | undefined,
): SavedServerSettings {
  return row === undefined
    ? { ...runtime, revision: 0, updatedAt: null }
    : { ...runtime, revision: row.revision, updatedAt: row.updatedAt };
}

const isSame = (a: RuntimeSettings, b: RuntimeSettings) =>
  a.idleMinutes === b.idleMinutes &&
  a.maxRunning === b.maxRunning &&
  a.memoryPerContainerMib === b.memoryPerContainerMib;

const touchesBudget = (change: ServerSettingsChange) =>
  change.maxRunning !== undefined || change.memoryPerContainerMib !== undefined;

type Announcer = ReturnType<typeof createAnnouncer>;

/** The two steps of a change that can fail: the budget check and the write. */
function createWriter(deps: ServerSettingsDependencies, announcer: Announcer) {
  const { repository, clock, logger } = deps;
  return {
    async checkBudget(next: RuntimeSettings): Promise<Result<true, UpdateError>> {
      const memTotalBytes = await deps.hostMemoryBytes();
      if (memTotalBytes === undefined) return err(SETTINGS_ERROR.hostUnavailable);
      const budget = checkMemoryBudget(next, memTotalBytes);
      return budget.ok ? ok(true) : err(budget.code);
    },
    save(next: RuntimeSettings): Result<true, typeof SETTINGS_ERROR.saveFailed> {
      try {
        const row = repository.save(next, clock.now().toISOString());
        announcer.announce(toSaved(next, row), next);
        return ok(true);
      } catch (cause) {
        logger.error('settings could not be saved', { cause: String(cause) });
        return err(SETTINGS_ERROR.saveFailed);
      }
    },
  };
}

export function createServerSettings(deps: ServerSettingsDependencies): ServerSettingsService {
  const { repository } = deps;
  const announcer = createAnnouncer({ publish: deps.publish, logger: deps.logger });
  const writer = createWriter(deps, announcer);
  const serial = createSerialRunner();

  const current = () => toRuntime(repository.read());

  async function view(): Promise<ServerSettingsView> {
    const memTotalBytes = await deps.hostMemoryBytes();
    const settings = toSaved(current(), repository.read());
    return { settings, host: memTotalBytes === undefined ? null : { memTotalBytes } };
  }

  async function apply(
    change: ServerSettingsChange,
  ): Promise<Result<ServerSettingsView, UpdateError>> {
    const before = current();
    const next = RuntimeSettings.parse({ ...before, ...change });
    if (touchesBudget(change)) {
      const budget = await writer.checkBudget(next);
      if (!budget.ok) return budget;
    }
    if (!isSame(next, before)) {
      const saved = writer.save(next);
      if (!saved.ok) return saved;
    }
    return ok(await view());
  }

  return {
    current,
    view,
    update: (change) => serial.run(() => apply(change)),
    onChange: announcer.add,
  };
}
