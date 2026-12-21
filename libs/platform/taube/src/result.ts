import type {
  LauncherClientErrorCode,
  LauncherClientResult,
} from '@taube-bot/platform/launcher-client';
import type { Ok } from '@taube-bot/shared/contracts';
import { TAUBE_ERROR } from './error-codes.constants';
import type { FailureDetails } from './parse/failure-details';

/** A Taube command that ended with a non-zero exit code. */
export interface CommandFailure {
  readonly ok: false;
  readonly code: typeof TAUBE_ERROR.commandFailed;
  readonly exitCode: number;
  /** The end of stderr, where Taube prints why (`taube: caller_conflict: …`). */
  readonly stderr: string;
  /** `failure.code` of the JSON on stdout, such as `request_id_conflict`, when Taube printed one. */
  readonly failureCode?: string;
  /**
   * Taube sent the prompt but got no receipt (`promptDelivered: null` on stdout): the run may
   * have it, so sending it again may deliver it twice.
   */
  readonly deliveryUnknown?: true;
}

/** Every way a Taube call fails besides a non-zero exit: the launcher's codes and bad output. */
export type TaubeErrorCode =
  LauncherClientErrorCode | typeof TAUBE_ERROR.invalidOutput | typeof TAUBE_ERROR.deltaGap;

/**
 * A failed call. When the call had to kill the Taube process in the container (a bad frame,
 * an abort, output over the cap), `kill` is the launcher's answer: a kill that failed must
 * not go unnoticed, because the process then keeps running.
 */
export interface Failure {
  readonly ok: false;
  readonly code: TaubeErrorCode;
  readonly kill?: LauncherClientResult<undefined>;
}

export type TaubeResult<Value> = Ok<Value> | Failure | CommandFailure;

export const commandFailure = (
  exitCode: number,
  stderr: string,
  details: FailureDetails = {},
): CommandFailure => ({ ok: false, code: TAUBE_ERROR.commandFailed, exitCode, stderr, ...details });
