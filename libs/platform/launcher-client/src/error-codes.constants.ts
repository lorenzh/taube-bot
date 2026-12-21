import type { LauncherErrorCode } from '@taube-bot/platform/launcher-contracts';
import type { ErrorCatalog, ErrorCode, Result } from '@taube-bot/shared/contracts';

/**
 * Codes the client adds to the launcher's own (spec §8.1): what goes wrong
 * between the server and the launcher, not inside the launcher.
 */
export const LAUNCHER_CLIENT_ERROR = {
  /** No connection: refused, reset or dropped in the middle of an answer. */
  unreachable: 'launcher-client.unreachable',
  /** The launcher did not answer within the time limit. */
  timeout: 'launcher-client.timeout',
  /** The caller's `AbortSignal` ended the request before the answer began. */
  aborted: 'launcher-client.aborted',
  /** The answer, a stream line or an error body does not match the contract. */
  invalidResponse: 'launcher-client.invalid-response',
  /** An exec stream ended without an `exit` or `error` frame. */
  interrupted: 'launcher-client.interrupted',
  /** `launcher.secret` does not exist: a setup without launcher, such as dev mode. */
  secretMissing: 'launcher-client.secret-missing',
  /** `launcher.secret` exists but cannot be read or is too short: a broken installation. */
  secretInvalid: 'launcher-client.secret-invalid',
} as const satisfies ErrorCatalog<'launcher-client'>;

export type LauncherClientOwnErrorCode = ErrorCode<typeof LAUNCHER_CLIENT_ERROR>;

/** Every failure of a client call: a launcher code or one of the client's own. */
export type LauncherClientErrorCode = LauncherErrorCode | LauncherClientOwnErrorCode;

export type LauncherClientResult<Value> = Result<Value, LauncherClientErrorCode>;
