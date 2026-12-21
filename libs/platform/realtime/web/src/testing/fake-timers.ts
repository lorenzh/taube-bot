import type { RealtimeTimers } from '../realtime-client';

/** Timers for tests: time stands still until `advance` moves it. */
export function createFakeTimers(): RealtimeTimers & { advance(ms: number): void } {
  let now = 0;
  let nextId = 0;
  const pending = new Map<number, { dueAt: number; callback: () => void }>();
  const nextDue = (limit: number) =>
    [...pending.entries()]
      .filter(([, timer]) => timer.dueAt <= limit)
      .sort(([a, first], [b, second]) => first.dueAt - second.dueAt || a - b)[0];
  return {
    set(callback, delayMs) {
      nextId += 1;
      pending.set(nextId, { dueAt: now + delayMs, callback });
      return nextId;
    },
    clear: (id) => pending.delete(id),
    advance(ms) {
      const target = now + ms;
      for (let due = nextDue(target); due !== undefined; due = nextDue(target)) {
        const [id, timer] = due;
        pending.delete(id);
        now = timer.dueAt;
        timer.callback();
      }
      now = target;
    },
  };
}
