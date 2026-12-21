import { systemClock, type Clock } from '@taube-bot/platform/server-kit';
import { createTransport } from './http/transport';
import { containerOperations, type ContainerOperations } from './operations/containers';
import { eventOperations, type EventOperations } from './operations/events';
import { execOperations, type ExecOperations } from './operations/exec';

/** Long enough for Docker to start an exec (the launcher allows it 10 s) and to answer a lifecycle call. */
export const DEFAULT_TIMEOUT_MS = 30_000;

export interface LauncherClientOptions {
  /** Origin of the launcher API, for example `http://launcher:9000`. */
  readonly baseUrl: string;
  /** Content of `launcher.secret`; see `loadLauncherSecret`. */
  readonly secret: string;
  /**
   * Time limit per request: until the answer is complete, or for a stream until it is
   * open (`exec`). A stream that is open has no limit, and `events` has none at all; the caller aborts it.
   */
  readonly timeoutMs?: number;
  readonly clock?: Clock;
}

/**
 * Typed client of the launcher API for the server (spec §8.1). Every operation answers
 * with a `Result` whose code is one of the launcher's (`LAUNCHER_ERROR`) or one of the
 * client's (`LAUNCHER_CLIENT_ERROR`): it never throws for a failure that can happen,
 * and every answer is checked with the schemas of `launcher-contracts`. The client logs
 * nothing, so neither the secret nor env values or stdin of an exec leave it.
 */
export type LauncherClient = ContainerOperations & ExecOperations & EventOperations;

export function createLauncherClient(options: LauncherClientOptions): LauncherClient {
  const transport = createTransport({
    baseUrl: options.baseUrl,
    secret: options.secret,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    clock: options.clock ?? systemClock,
  });
  return {
    ...containerOperations(transport),
    ...execOperations(transport),
    ...eventOperations(transport),
  };
}
