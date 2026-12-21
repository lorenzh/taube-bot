import { LAUNCHER_AUTH_HEADER, LAUNCHER_AUTH_SCHEME } from '@taube-bot/platform/launcher-contracts';
import type { Clock } from '@taube-bot/platform/server-kit';
import { err } from '@taube-bot/shared/contracts';
import type { LauncherClientResult } from '../error-codes.constants';
import { failureOf } from './error-response';
import { startGuard } from './guard';

export interface TransportOptions {
  /** Origin of the launcher API, for example `http://launcher:9000`. */
  readonly baseUrl: string;
  readonly secret: string;
  readonly timeoutMs: number;
  readonly clock: Clock;
}

export interface Call {
  readonly method: 'GET' | 'POST' | 'DELETE';
  readonly path: string;
  /** Sent as JSON; may hold vault values or stdin, so nothing here is ever logged. */
  readonly body?: unknown;
  readonly signal?: AbortSignal | undefined;
  /**
   * Skips the time limit; only `signal` ends the call. For a stream that may stay quiet:
   * the launcher sends no headers of `events` before the first event.
   */
  readonly unlimited?: boolean;
}

export interface Transport {
  /**
   * Sends the call and gives a 2xx response to `handle`; any other status becomes the
   * launcher's error code. The time limit covers the answer and `handle`, so `handle` of a
   * stream returns as soon as the stream is open. A network error, a time limit or an
   * abort that `handle` runs into becomes a code too; this function never throws.
   */
  run<Value>(
    call: Call,
    handle: (response: Response) => Promise<LauncherClientResult<Value>>,
  ): Promise<LauncherClientResult<Value>>;
}

export function createTransport(options: TransportOptions): Transport {
  const { baseUrl, secret, timeoutMs, clock } = options;
  const authorization = `${LAUNCHER_AUTH_SCHEME} ${secret}`;
  return {
    async run(call, handle) {
      const guard = startGuard(clock, call.unlimited === true ? undefined : timeoutMs, call.signal);
      try {
        const response = await fetch(new URL(call.path, baseUrl), {
          method: call.method,
          headers: {
            [LAUNCHER_AUTH_HEADER]: authorization,
            ...(call.body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          ...(call.body === undefined ? {} : { body: JSON.stringify(call.body) }),
          signal: guard.signal,
        });
        return response.ok ? await handle(response) : await failureOf(response);
      } catch {
        // The error object is dropped on purpose: it can quote the URL and request details.
        return err(guard.failure());
      } finally {
        guard.stop();
      }
    },
  };
}
