import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { RUNTIME_ERROR } from './error-codes.constants';
import { MEMORY_PER_CONTAINER_MIB, MIB_PER_GIB, SYSTEM_RESERVE_MIB } from './runtime.constants';
import type { RuntimeSettings } from './runtime-settings';

const BYTES_PER_MIB = 1024 * 1024;
const BYTES_PER_GIB = MIB_PER_GIB * BYTES_PER_MIB;

// These checks live in `contracts` because the server validates settings with them and the
// app shows the largest value that fits (spec §8.4).

/**
 * Memory the agent containers may use together: host RAM minus 2 GiB (E72). Docker's
 * `MemTotal` is a little below the installed RAM, so it is rounded up to whole GiB first;
 * otherwise an 8 GB host would reject the default of 2 × 3 GiB.
 */
export function agentBudgetMib(memTotalBytes: number): number {
  return Math.ceil(memTotalBytes / BYTES_PER_GIB) * MIB_PER_GIB - SYSTEM_RESERVE_MIB;
}

type BudgetSettings = Pick<RuntimeSettings, 'maxRunning' | 'memoryPerContainerMib'>;
type InvalidInput = typeof RUNTIME_ERROR.invalidMemoryInput;

const isCount = (value: number) => Number.isInteger(value) && value >= 1;

/** Settings save only when `maxRunning` × memory per container fits the budget (spec §8.4). */
export function checkMemoryBudget(
  settings: BudgetSettings,
  memTotalBytes: number,
): Result<{ budgetMib: number }, typeof RUNTIME_ERROR.memoryOverBudget | InvalidInput> {
  const { maxRunning, memoryPerContainerMib } = settings;
  if (![maxRunning, memoryPerContainerMib, memTotalBytes].every(isCount)) {
    return err(RUNTIME_ERROR.invalidMemoryInput);
  }
  const budgetMib = agentBudgetMib(memTotalBytes);
  return maxRunning * memoryPerContainerMib <= budgetMib
    ? ok({ budgetMib })
    : err(RUNTIME_ERROR.memoryOverBudget);
}

/**
 * The largest memory per container that fits for `maxRunning` containers, in 0.5 GiB steps;
 * `null` when not even the lower limit of 1.5 GiB fits (spec §8.4).
 */
export function largestMemoryPerContainerMib(
  maxRunning: number,
  memTotalBytes: number,
): Result<number | null, InvalidInput> {
  if (!isCount(maxRunning) || !isCount(memTotalBytes)) return err(RUNTIME_ERROR.invalidMemoryInput);
  const { min, step } = MEMORY_PER_CONTAINER_MIB;
  const largest = Math.floor(agentBudgetMib(memTotalBytes) / maxRunning / step) * step;
  return ok(largest >= min ? largest : null);
}
