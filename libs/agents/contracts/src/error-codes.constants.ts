import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const AGENTS_ERROR = {
  notFound: 'agents.not-found',
  /** The name gives no usable ID (no letter or digit). */
  invalidName: 'agents.invalid-name',
  /** The name gives the ID `taube`, which belongs to the built-in agent. */
  reservedId: 'agents.reserved-id',
  taubeUndeletable: 'agents.taube-undeletable',
  /** The backend cannot change while a turn runs (spec §9.1). */
  turnRunning: 'agents.turn-running',
  /** A cleanup or the move to the trash failed; the agent is kept and a retry is safe. */
  deleteFailed: 'agents.delete-failed',
  /** The rendered system rules (targets, profiles) exceed 16 KB (spec §9.3). */
  systemRulesTooLarge: 'agents.system-rules-too-large',
  /** The global instruction exceeds 16 KB (spec §9.3). */
  globalInstructionTooLarge: 'agents.global-instruction-too-large',
  /** A file in `DATA/global` or a workspace could not be written; the start cannot go on. */
  fileWriteFailed: 'agents.file-write-failed',
  /** A setup script ended with an exit code other than 0, or could not run (spec §3.4). */
  setupFailed: 'agents.setup-failed',
  /** The agent made `/workspace/setup.sh` larger than 1 MiB; it is not read or run. */
  setupScriptTooLarge: 'agents.setup-script-too-large',
  /** A setup script ran longer than 15 min (spec §3.4). */
  setupTimedOut: 'agents.setup-timed-out',
} as const satisfies ErrorCatalog<'agents'>;

export type AgentsErrorCode = ErrorCode<typeof AGENTS_ERROR>;
