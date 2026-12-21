import {
  checkMemoryBudget,
  largestMemoryPerContainerMib,
  type RuntimeSettings,
} from '@taube-bot/runtime/contracts/settings';
import type { ServerSettingsChange } from '@taube-bot/settings/contracts';

const touchesBudget = (change: ServerSettingsChange) =>
  change.maxRunning !== undefined || change.memoryPerContainerMib !== undefined;

/** The largest memory per container (MiB) that fits `maxRunning` containers; `null` if none or unknown. */
export function largestMemoryMib(
  settings: RuntimeSettings | null,
  memTotalBytes: number | null,
): number | null {
  if (settings === null || memTotalBytes === null) return null;
  const largest = largestMemoryPerContainerMib(settings.maxRunning, memTotalBytes);
  return largest.ok ? largest.value : null;
}

/**
 * The error code of the memory budget when `change` would not fit, else `null`. The check is
 * skipped while the host memory is unknown: the server answers then.
 */
export function budgetFailure(
  settings: RuntimeSettings | null,
  memTotalBytes: number | null,
  change: ServerSettingsChange,
): string | null {
  if (settings === null || memTotalBytes === null || !touchesBudget(change)) return null;
  const budget = checkMemoryBudget(
    {
      maxRunning: change.maxRunning ?? settings.maxRunning,
      memoryPerContainerMib: change.memoryPerContainerMib ?? settings.memoryPerContainerMib,
    },
    memTotalBytes,
  );
  return budget.ok ? null : budget.code;
}
