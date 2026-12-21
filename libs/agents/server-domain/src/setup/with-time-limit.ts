import type { Clock } from '@taube-bot/platform/server-kit';

export const TIMED_OUT = 'timed-out';

/**
 * Starts a task with an abort signal and settles with its value, or with `TIMED_OUT` once
 * `limitMs` passes on the clock; then the signal aborts and the task's late value is ignored.
 */
export function withTimeLimit<Value>(
  clock: Clock,
  limitMs: number,
  task: (signal: AbortSignal) => Promise<Value>,
): Promise<Value | typeof TIMED_OUT> {
  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    const timer = clock.setTimer(() => {
      controller.abort();
      resolve(TIMED_OUT);
    }, limitMs);
    task(controller.signal).then(
      (value) => {
        timer.cancel();
        resolve(value);
      },
      (error: unknown) => {
        timer.cancel();
        reject(error);
      },
    );
  });
}
