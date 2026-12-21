import { LAUNCHER_ROUTES, LauncherEvent } from '@taube-bot/platform/launcher-contracts';
import { ok } from '@taube-bot/shared/contracts';
import type { LauncherClientResult } from '../error-codes.constants';
import type { Transport } from '../http/transport';
import { streamItems } from '../stream/items';

export interface StreamOptions {
  /** Aborting ends the iteration without an item and closes the connection. */
  readonly signal?: AbortSignal;
}

/** One line of the stream: an event, or the failure that ends the stream. */
export type EventItem = LauncherClientResult<LauncherEvent>;

export interface EventOperations {
  /**
   * The stream of container events (`create`, `start`, `die`, `oom`). It ends when the
   * caller aborts (no item), when the launcher closes it (no item) or after one failed
   * item: `unreachable` for a broken connection, `invalid-response` for a bad line. The
   * client never reconnects and never replays missed events; the caller reconnects and
   * then reads `status` to catch up.
   */
  events(options?: StreamOptions): Promise<LauncherClientResult<AsyncIterable<EventItem>>>;
}

export function eventOperations(transport: Transport): EventOperations {
  return {
    events: (options = {}) =>
      transport.run(
        {
          method: 'GET',
          path: LAUNCHER_ROUTES.events,
          signal: options.signal,
          unlimited: true,
        },
        async (response) => ok(streamItems(response, LauncherEvent, options.signal)),
      ),
  };
}
