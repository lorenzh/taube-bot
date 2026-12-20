/**
 * Outcome of an operation that can fail in an expected way. Failures carry a
 * code from a domain's error catalog instead of a thrown string (spec §10.4).
 */
export type Result<Value, Code extends string> = Ok<Value> | Err<Code>;

export interface Ok<Value> {
  readonly ok: true;
  readonly value: Value;
}

export interface Err<Code extends string> {
  readonly ok: false;
  readonly code: Code;
}

export function ok<Value>(value: Value): Ok<Value> {
  return { ok: true, value };
}

export function err<const Code extends string>(code: Code): Err<Code> {
  return { ok: false, code };
}
