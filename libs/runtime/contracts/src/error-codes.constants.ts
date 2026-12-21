import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const RUNTIME_ERROR = {
  /** `maxRunning` × memory per container exceeds the agent budget (spec §8.4, E72). */
  memoryOverBudget: 'runtime.memory-over-budget',
  /** `maxRunning`, memory or `MemTotal` is not a usable number (e.g. a form being edited). */
  invalidMemoryInput: 'runtime.invalid-memory-input',
  /** Waiting for an agent's mutex took longer than the caller allows (spec §2.3). */
  lockTimeout: 'runtime.lock-timeout',
} as const satisfies ErrorCatalog<'runtime'>;

export type RuntimeErrorCode = ErrorCode<typeof RUNTIME_ERROR>;
