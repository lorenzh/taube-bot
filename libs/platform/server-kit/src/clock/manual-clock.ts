import type { Clock } from './clock';

/** A clock for tests: time stands still until `advance` moves it. */
export interface ManualClock extends Clock {
  /** Moves time forward (never back) and runs every timer that falls due, earliest first. */
  advance(ms: number): void;
}

interface PendingTimer {
  readonly id: number;
  readonly dueAt: number;
  readonly callback: () => void;
}

/** Earliest due time first; timers due at the same time run in the order they were set. */
function takeNextDue(pending: PendingTimer[], limit: number): PendingTimer | undefined {
  const next = pending.reduce<PendingTimer | undefined>(
    (best, timer) =>
      timer.dueAt <= limit && (best === undefined || timer.dueAt < best.dueAt) ? timer : best,
    undefined,
  );
  if (next !== undefined) {
    pending.splice(pending.indexOf(next), 1);
  }
  return next;
}

export function createManualClock(start: Date): ManualClock {
  let current = start.getTime();
  let nextId = 0;
  const pending: PendingTimer[] = [];

  return {
    now: () => new Date(current),
    setTimer(callback, delayMs) {
      // Like `setTimeout`, a negative delay counts as 0, so time never runs backwards.
      const timer = { id: nextId++, dueAt: current + Math.max(0, delayMs), callback };
      pending.push(timer);
      return {
        cancel() {
          const index = pending.indexOf(timer);
          if (index >= 0) {
            pending.splice(index, 1);
          }
        },
      };
    },
    advance(ms) {
      if (ms < 0) {
        throw new RangeError('A clock cannot go back in time');
      }
      const target = current + ms;
      for (let due = takeNextDue(pending, target); due; due = takeNextDue(pending, target)) {
        // Inside a callback the clock shows the moment the timer was due.
        current = due.dueAt;
        due.callback();
      }
      current = target;
    },
  };
}
