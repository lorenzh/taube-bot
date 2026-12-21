import {
  LAUNCHER_EVENT_TYPES,
  LauncherEvent,
  type LauncherEvent as LauncherEventType,
} from '@taube-bot/platform/launcher-contracts';
import type { DockerEvent } from '@taube-bot/launcher/server-data';
import { LABELS } from '../template/template.constants';

const MS_PER_SECOND = 1000;

/** Filters of Docker's event stream: the four container events of launcher containers. */
export const EVENT_FILTERS = {
  type: ['container'],
  event: [...LAUNCHER_EVENT_TYPES],
  label: [LABELS.role],
} as const;

/**
 * A Docker container event as a launcher event (spec §2.2). Docker lists the
 * container's name and labels in `Actor.Attributes`, and the exit code for `die`.
 * Events of other containers or actions give `undefined`.
 */
export function toLauncherEvent(event: DockerEvent): LauncherEventType | undefined {
  const { name, exitCode } = event.Actor.Attributes;
  const parsed = LauncherEvent.safeParse({
    type: event.Action,
    name,
    role: event.Actor.Attributes[LABELS.role],
    time: new Date(event.time * MS_PER_SECOND).toISOString(),
    ...(event.Action === 'die' && exitCode !== undefined ? { exitCode: Number(exitCode) } : {}),
  });
  return parsed.success ? parsed.data : undefined;
}
