import type { Clock } from '@taube-bot/platform/server-kit';

/** A signal that aborts after `delayMs` or with `parent`; `dispose` cancels the timer. */
export function boundedSignal(clock: Clock, delayMs: number, parent: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = clock.setTimer(abort, delayMs);
  parent.addEventListener('abort', abort, { once: true });
  if (parent.aborted) abort();
  return {
    signal: controller.signal,
    dispose() {
      timer.cancel();
      parent.removeEventListener('abort', abort);
    },
  };
}
