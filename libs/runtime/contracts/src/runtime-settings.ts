import * as z from 'zod';
import { DEFAULT_MAX_RUNNING, IDLE_MINUTES, MEMORY_PER_CONTAINER_MIB } from './runtime.constants';

/** Global idle time in whole minutes (spec §2.1, E76); agents may override it. */
export const IdleMinutes = z.int().min(IDLE_MINUTES.min).max(IDLE_MINUTES.max);

/** Agent containers that may run at the same time (spec §8.4); the budget limits it further. */
export const MaxRunning = z.int().min(1);

/** Memory limit per agent container in MiB, in 0.5 GiB steps (spec §8.4, E72). */
export const MemoryPerContainerMib = z
  .int()
  .min(MEMORY_PER_CONTAINER_MIB.min)
  .multipleOf(MEMORY_PER_CONTAINER_MIB.step);

/**
 * Server settings of the container runtime. Saving them also needs `checkMemoryBudget`,
 * which depends on the host's RAM.
 */
export const RuntimeSettings = z.strictObject({
  idleMinutes: IdleMinutes.default(IDLE_MINUTES.default),
  maxRunning: MaxRunning.default(DEFAULT_MAX_RUNNING),
  memoryPerContainerMib: MemoryPerContainerMib.default(MEMORY_PER_CONTAINER_MIB.default),
});
export type RuntimeSettings = z.infer<typeof RuntimeSettings>;
