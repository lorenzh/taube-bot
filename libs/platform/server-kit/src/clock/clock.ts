/** A scheduled callback that can still be cancelled. */
export interface Timer {
  cancel(): void;
}

/**
 * Time source of the server. State machines, schedulers and loggers take a
 * `Clock` instead of calling `Date` or `setTimeout`, so unit tests move time
 * with `createManualClock` and never wait (spec §13).
 */
export interface Clock {
  now(): Date;
  /** Runs `callback` once after `delayMs`. */
  setTimer(callback: () => void, delayMs: number): Timer;
}
