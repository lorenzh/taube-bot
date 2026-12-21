import { MEMORY_PER_TAUBE_SESSION_MIB } from './settings.constants';

/** Taube sessions per container that fit into the memory, at least 1 (spec §8.4). */
export function suggestedTaubeSessions(memoryPerContainerMib: number): number {
  return Math.max(1, Math.floor(memoryPerContainerMib / MEMORY_PER_TAUBE_SESSION_MIB));
}
