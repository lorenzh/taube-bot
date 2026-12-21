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
} as const satisfies ErrorCatalog<'agents'>;

export type AgentsErrorCode = ErrorCode<typeof AGENTS_ERROR>;
