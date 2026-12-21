import {
  AGENT_ROLES,
  MIN_CPUS,
  type ContainerLimits,
  type Role,
} from '@taube-bot/platform/launcher-contracts';

const GIB = 1024 * 1024 * 1024;

/** System, nginx, server and launcher (1.5 GB) plus a buffer (0.5 GB), spec §8.4. */
export const SYSTEM_RESERVE_BYTES = 2 * GIB;
/** Upper bound for a login container; it runs one login command. */
export const LOGIN_MEMORY_MAX_BYTES = 1 * GIB;
/** Upper bound for CPUs of any container; the host's CPU count bounds it too. */
export const MAX_CPUS = 4;
const NANO = 1e9;

/** What the launcher knows about the host from Docker's `info`. */
export interface HostResources {
  readonly memTotalBytes: number;
  readonly cpus: number;
}

export const isAgentRole = (role: Role): boolean => (AGENT_ROLES as readonly Role[]).includes(role);

/**
 * Memory all running agent containers may share: host RAM minus 2 GiB (spec §8.4, E72).
 * `MemTotal` leaves out what the kernel reserves, so an 8 GB host reports about
 * 7.6 GiB; rounded up to whole GiB it counts as the 8 GB the spec plans with.
 */
export function agentBudget(memTotalBytes: number): number {
  const hostBytes = Math.ceil(memTotalBytes / GIB) * GIB;
  return Math.max(0, hostBytes - SYSTEM_RESERVE_BYTES);
}

/** Wanted limits within the fixed upper bounds (spec §8.1, §8.4). */
export function clampLimits(
  role: Role,
  limits: ContainerLimits,
  host: HostResources,
): ContainerLimits {
  const memoryMax = isAgentRole(role) ? agentBudget(host.memTotalBytes) : LOGIN_MEMORY_MAX_BYTES;
  return {
    memoryBytes: Math.min(limits.memoryBytes, memoryMax),
    cpus: Math.min(limits.cpus, MAX_CPUS, host.cpus),
  };
}

/**
 * Docker counts CPUs in billionths and reads 0 as no limit, so the result is
 * never below the schema's lower bound.
 */
export const nanoCpus = (cpus: number): number => Math.round(Math.max(cpus, MIN_CPUS) * NANO);

/** Whether a container may start next to the running ones (spec §8.4). */
export function fitsBudget(
  memoryBytes: number,
  runningBytes: readonly number[],
  memTotalBytes: number,
): boolean {
  const used = runningBytes.reduce((sum, bytes) => sum + bytes, 0);
  return used + memoryBytes <= agentBudget(memTotalBytes);
}
