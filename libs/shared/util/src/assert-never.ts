/**
 * Closes an exhaustive `switch`: the call only compiles when every case is
 * handled, so no branch exists for cases that cannot happen (spec §10.4).
 */
export function assertNever(value: never): never {
  throw new Error(`Unhandled case: ${String(value)}`);
}
