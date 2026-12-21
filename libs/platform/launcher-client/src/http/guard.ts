import type { Clock } from '@taube-bot/platform/server-kit';
import { LAUNCHER_CLIENT_ERROR, type LauncherClientOwnErrorCode } from '../error-codes.constants';

/** Time limit and caller abort of one request, as one signal. */
export interface Guard {
  readonly signal: AbortSignal;
  /** Ends the time limit; the caller's abort stays in force for a stream. */
  stop(): void;
  /** Why the request threw: the time limit, the caller or the network. */
  failure(): LauncherClientOwnErrorCode;
}

/** Without `timeoutMs` only the caller's abort ends the request. */
export function startGuard(
  clock: Clock,
  timeoutMs: number | undefined,
  caller?: AbortSignal,
): Guard {
  const timeout = new AbortController();
  const timer =
    timeoutMs === undefined ? undefined : clock.setTimer(() => timeout.abort(), timeoutMs);
  return {
    signal: caller === undefined ? timeout.signal : AbortSignal.any([timeout.signal, caller]),
    stop: () => timer?.cancel(),
    failure() {
      if (timeout.signal.aborted) return LAUNCHER_CLIENT_ERROR.timeout;
      return caller?.aborted === true
        ? LAUNCHER_CLIENT_ERROR.aborted
        : LAUNCHER_CLIENT_ERROR.unreachable;
    },
  };
}
