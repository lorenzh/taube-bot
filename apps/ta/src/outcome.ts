import { AGENT_API_ERROR, errorBodyOf } from '@taube-bot/agent-api/contracts';

/** Why a command failed: the code a program matches and the sentence an agent reads. */
export interface Failure {
  readonly code: string;
  readonly message: string;
}

export type Outcome<Value = unknown> =
  { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly failure: Failure };

export const succeed = <Value>(value: Value): Outcome<Value> => ({ ok: true, value });

export const fail = (code: string, message = errorBodyOf(code).error): Outcome<never> => ({
  ok: false,
  failure: { code, message },
});

/** A command line that does not fit the command (`agent-api.usage`). */
export const usageError = (message: string): Outcome<never> => fail(AGENT_API_ERROR.usage, message);
