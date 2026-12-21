import type { LauncherClient } from '@taube-bot/platform/launcher-client';
import type { LauncherEvent } from '@taube-bot/platform/launcher-contracts';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import { EVENTS_RECONNECT_DELAY_MS } from './control.constants';

export interface LauncherEventsDependencies {
  readonly launcher: Pick<LauncherClient, 'events'>;
  readonly clock: Clock;
  readonly logger: Logger;
  onEvent(event: LauncherEvent): void;
  /** Catches up with what happened while the stream was down (`status`). */
  catchUp(): Promise<void>;
}

export interface LauncherEvents {
  /** Reads the event stream until `close`, and opens it again whenever it ends. */
  listen(): void;
  close(): void;
}

/** Waits `ms` on the clock; settles at once once `signal` aborted, also before the call. */
export function pause(clock: Clock, ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      timer.cancel();
      resolve();
    };
    // The listener goes once the pause is over: one long-lived signal serves many pauses.
    const timer = clock.setTimer(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function readOnce(deps: LauncherEventsDependencies, signal: AbortSignal, catchUp: boolean) {
  // The launcher sends headers only with the first event, so the stream counts as open once
  // asked for; catching up meanwhile leaves no gap.
  const opening = deps.launcher.events({ signal });
  if (catchUp) await deps.catchUp();
  const opened = await opening;
  if (!opened.ok) return deps.logger.warn('launcher events unavailable', { code: opened.code });
  for await (const item of opened.value) {
    if (item.ok) deps.onEvent(item.value);
    else deps.logger.warn('launcher event stream failed', { code: item.code });
  }
  return undefined;
}

/**
 * The launcher's container events (spec §2.2). The client never reconnects, so this does,
 * after a pause, and then reads `status` for the events it missed.
 */
export function createLauncherEvents(deps: LauncherEventsDependencies): LauncherEvents {
  const controller = new AbortController();
  const { signal } = controller;
  const loop = async () => {
    for (let reconnect = false; !signal.aborted; reconnect = true) {
      await readOnce(deps, signal, reconnect).catch((error: unknown) =>
        deps.logger.error('launcher events failed', { cause: String(error) }),
      );
      if (!signal.aborted) await pause(deps.clock, EVENTS_RECONNECT_DELAY_MS, signal);
    }
  };
  return {
    listen: () => void loop(),
    close: () => controller.abort(),
  };
}
