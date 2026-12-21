import type { Logger } from '@taube-bot/platform/server-kit';
import type { RuntimeSettings } from '@taube-bot/runtime/contracts/settings';
import type { SavedServerSettings } from '@taube-bot/settings/contracts';

export type ChangeListener = (settings: RuntimeSettings) => void;

/**
 * Tells everyone about a saved change: the realtime event first, then the listeners of other
 * domains. A change is already stored when this runs, so a failing receiver is logged and the
 * others still hear it.
 */
export function createAnnouncer(options: {
  readonly publish: (settings: SavedServerSettings) => void;
  readonly logger: Logger;
}) {
  const listeners = new Set<ChangeListener>();
  return {
    add(listener: ChangeListener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    announce(saved: SavedServerSettings, runtime: RuntimeSettings): void {
      const receivers = [
        () => options.publish(saved),
        ...[...listeners].map((l) => () => l(runtime)),
      ];
      for (const receive of receivers) {
        try {
          receive();
        } catch (cause) {
          options.logger.error('settings change was saved but could not be announced', {
            cause: String(cause),
          });
        }
      }
    },
  };
}
