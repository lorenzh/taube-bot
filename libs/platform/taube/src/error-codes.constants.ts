import type { ErrorCatalog } from '@taube-bot/shared/contracts';

/** Codes of the Taube calls (spec §10.2), besides the launcher client's own. */
export const TAUBE_ERROR = {
  /** A Taube command ended with a non-zero exit code; the failure carries the code and stderr. */
  commandFailed: 'taube.command-failed',
  /** The output of a command, or a line of a stream, is not what the contract promises. */
  invalidOutput: 'taube.invalid-output',
  /** A delta stream skipped a sequence number; Taube says to restart the command then. */
  deltaGap: 'taube.delta-gap',
} as const satisfies ErrorCatalog<'taube'>;
