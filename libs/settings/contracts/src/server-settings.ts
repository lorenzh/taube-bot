import {
  IdleMinutes,
  MaxRunning,
  MemoryPerContainerMib,
} from '@taube-bot/runtime/contracts/settings';
import * as z from 'zod';

/** The date a revision was saved at; UTC ISO string like every time in the API (spec §10.4). */
const SavedAt = z.iso.datetime();

/**
 * A change of the server settings: one to three of the fields, each as the runtime domain
 * checks it. Unknown fields are refused instead of dropped. Saving a change of `maxRunning`
 * or of the memory also needs the memory budget check (`checkMemoryBudget`).
 */
export const ServerSettingsChange = z
  .strictObject({
    idleMinutes: IdleMinutes,
    maxRunning: MaxRunning,
    memoryPerContainerMib: MemoryPerContainerMib,
  })
  .partial()
  .refine((change) => Object.keys(change).length > 0, 'A change needs at least one field');
export type ServerSettingsChange = z.infer<typeof ServerSettingsChange>;

/** The saved values, with the revision that orders them. */
export const SavedServerSettings = z.strictObject({
  idleMinutes: IdleMinutes,
  maxRunning: MaxRunning,
  memoryPerContainerMib: MemoryPerContainerMib,
  /** 0 until the first save; every save adds 1. A device ignores an older revision. */
  revision: z.int().nonnegative(),
  /** `null` while nothing was saved and the defaults apply. */
  updatedAt: SavedAt.nullable(),
});
export type SavedServerSettings = z.infer<typeof SavedServerSettings>;

/** What the settings page needs from the host to offer the memory choices (spec §8.4). */
export const HostMemory = z.strictObject({
  /** Docker's `MemTotal` as the launcher reports it. */
  memTotalBytes: z.int().positive(),
});
export type HostMemory = z.infer<typeof HostMemory>;

/** Answer of `GET /api/settings/server` and of a saved `PATCH`. */
export const ServerSettingsView = z.strictObject({
  settings: SavedServerSettings,
  /** `null` while the launcher cannot be asked; the page then keeps the memory fields locked. */
  host: HostMemory.nullable(),
});
export type ServerSettingsView = z.infer<typeof ServerSettingsView>;

/** Payload of the realtime event `settings.changed`: the settings as saved. */
export const SettingsChanged = SavedServerSettings;
export type SettingsChanged = SavedServerSettings;
