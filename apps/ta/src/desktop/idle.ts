export interface IdleDeps {
  readonly idleMs: number;
  now(): number;
}

/** Idle once no viewer, controller or browser client was connected for `idleMs`. */
export function createIdleTimer({ idleMs, now }: IdleDeps) {
  let since = now();
  return {
    /** Call on every check with the number of open connections. */
    expired(connections: number): boolean {
      if (connections > 0) {
        since = now();
        return false;
      }
      return now() - since >= idleMs;
    },
  };
}
