import type { LauncherClientErrorCode } from '@taube-bot/platform/launcher-client';
import type { Err, Ok } from '@taube-bot/shared/contracts';
import { TAUBE_ERROR } from './error-codes.constants';

/** A Taube command that ended with a non-zero exit code. */
export interface CommandFailure {
  readonly ok: false;
  readonly code: typeof TAUBE_ERROR.commandFailed;
  readonly exitCode: number;
  /** The end of stderr, where Taube prints why (`taube: caller_conflict: …`). */
  readonly stderr: string;
}

/** Every way a Taube call fails besides a non-zero exit: the launcher's codes and bad output. */
export type TaubeErrorCode =
  LauncherClientErrorCode | typeof TAUBE_ERROR.invalidOutput | typeof TAUBE_ERROR.deltaGap;

export type TaubeResult<Value> = Ok<Value> | Err<TaubeErrorCode> | CommandFailure;

export const commandFailure = (exitCode: number, stderr: string): CommandFailure => ({
  ok: false,
  code: TAUBE_ERROR.commandFailed,
  exitCode,
  stderr,
});
