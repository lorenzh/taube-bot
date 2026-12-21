import { systemClock } from '@taube-bot/platform/server-kit';
import type { LocalTaube } from '@taube-bot/platform/taube-testing';
import { freshDatabase, openChatOn, type ChatTestOptions } from './chat-test-setup';
import { severableTaube } from './severable-taube';

type Options = Omit<ChatTestOptions, 'taube'>;
type Parts = Pick<ReturnType<typeof freshDatabase>, 'dataDir' | 'db'>;

function openOn(local: LocalTaube, parts: Parts, options: Options) {
  const link = severableTaube(local.client);
  const opened = openChatOn({ ...parts, clock: systemClock, taube: link.taube }, options);
  return { ...opened, local, sever: link.sever };
}

/**
 * The chat on a migrated database with the real queue and a fake runtime, whose Taube calls
 * run the pinned Taube CLI with its test adapter (spec §13), on the system clock.
 */
export const setupRealChat = (local: LocalTaube, options: Options = {}) =>
  openOn(local, freshDatabase(), options);

export type RealChat = ReturnType<typeof setupRealChat>;

/**
 * The server restarts: the old process's Taube calls never return, and a new chat opens on
 * the same database. Taube's runs go on in the container (spec §2.4).
 */
export function restartRealChat(old: RealChat, options: Options = {}): RealChat {
  old.sever();
  return openOn(old.local, { dataDir: old.dataDir, db: old.db }, options);
}

/**
 * Waits until `check` holds, in real time: real Taube runs take a while. A check that calls
 * the Taube CLI should pass a longer `intervalMs`, since each call starts a process.
 */
export async function eventually(
  check: () => boolean | Promise<boolean>,
  { timeoutMs = 20_000, intervalMs = 25 } = {},
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('condition not reached in time');
    await Bun.sleep(intervalMs);
  }
}
