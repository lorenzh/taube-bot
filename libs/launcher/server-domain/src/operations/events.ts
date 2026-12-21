import type { LauncherEvent } from '@taube-bot/platform/launcher-contracts';
import { EVENT_FILTERS, toLauncherEvent } from '../events/event-mapping';
import type { LauncherContext } from './context';

/** `create`, `start`, `die` and `oom` of launcher containers until `signal` aborts (spec §2.2). */
export async function* events(
  { docker }: LauncherContext,
  signal: AbortSignal,
): AsyncGenerator<LauncherEvent> {
  for await (const dockerEvent of docker.events(EVENT_FILTERS, signal)) {
    const event = toLauncherEvent(dockerEvent);
    if (event !== undefined) yield event;
  }
}
