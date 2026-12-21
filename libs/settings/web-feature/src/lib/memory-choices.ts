import {
  agentBudgetMib,
  MEMORY_PER_CONTAINER_MIB,
  MIB_PER_GIB,
} from '@taube-bot/runtime/contracts/settings';
import type { SelectOption } from '@taube-bot/shared/ui';

/** Memory per container the user can choose: 1.5 GiB up to the agent budget, in 0.5 GiB steps. */
export function memoryChoicesMib(memTotalBytes: number | null, current: number): number[] {
  if (memTotalBytes === null) return [current];
  const { min, step } = MEMORY_PER_CONTAINER_MIB;
  const budget = agentBudgetMib(memTotalBytes);
  const choices: number[] = [];
  for (let mib = min; mib <= budget; mib += step) choices.push(mib);
  return choices.includes(current) ? choices : [...choices, current].sort((a, b) => a - b);
}

/** The most containers that can run at all: each needs at least the lower memory limit. */
export function maxRunningLimit(memTotalBytes: number | null, current: number): number {
  if (memTotalBytes === null) return current;
  return Math.max(
    current,
    Math.floor(agentBudgetMib(memTotalBytes) / MEMORY_PER_CONTAINER_MIB.min),
  );
}

export const toGib = (mib: number): number => mib / MIB_PER_GIB;

/** A choice of the memory select: its value is the number of MiB as text. */
export function memoryOption(mib: number, label: string): SelectOption {
  return { value: String(mib), label, description: '' };
}

/** One line under the memory row: a translation key and its parameters. */
export interface MemoryNote {
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}
