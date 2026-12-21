import type { Clock, Timer } from '@taube-bot/platform/server-kit';
import { nextDailyTime } from '@taube-bot/shared/util';
export { backup } from './archive';
export function nextBackup(now: Date, zone: string) {
  return nextDailyTime(now, zone, 3, 17);
}
interface Options {
  clock: Clock;
  zone: string;
  run: () => Promise<unknown>;
  failed: () => void;
}
export function startBackup({ clock, zone, run, failed }: Options) {
  let timer: Timer | undefined;
  let closed = false;
  let last: string | null = null;
  let state = 'pending';
  let next: Date | null = null;
  function schedule() {
    if (closed) return;
    const now = clock.now();
    next = nextBackup(now, zone);
    timer = clock.setTimer(() => void execute(), next.getTime() - now.getTime());
  }
  async function execute() {
    state = 'running';
    next = null;
    try {
      await run();
      state = 'success';
    } catch {
      state = 'failed';
      failed();
    } finally {
      last = clock.now().toISOString();
      schedule();
    }
  }
  schedule();
  return {
    status: () => ({ state, last, next: next?.toISOString() ?? null }),
    close() {
      closed = true;
      timer?.cancel();
    },
  };
}
