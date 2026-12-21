/**
 * States of an agent container (spec §2.1). The spec names them `gestoppt`, `startet`,
 * `bereit`, `arbeitet` and `fehler`.
 */
export const CONTAINER_STATES = ['stopped', 'starting', 'ready', 'working', 'error'] as const;

/**
 * Sub-phases of `starting` in their order (spec §2.1, §2.2): waits for a free slot
 * (§8.4), container created, container starts (until `init-fertig`), Taube configuration,
 * global setup, agent setup.
 */
export const START_PHASES = [
  'waiting-for-slot',
  'creating',
  'container-starting',
  'taube-config',
  'setup-global',
  'setup-agent',
] as const;

/**
 * Causes a chat shows as "Fehler: Ursache" (spec §2.1, §2.2). `container-exited` and
 * `memory` also end a running container; the others only happen while it starts.
 */
export const FAILURE_CAUSES = [
  'container',
  'container-exited',
  'memory',
  'taube-config',
  'setup-global',
  'setup-agent',
  'login-missing',
  'session-mode-missing',
] as const;

/** Kinds of queue entries (spec §2.3: `nachricht`, `routine`, `subagent`). */
export const QUEUE_ENTRY_KINDS = ['message', 'routine', 'subagent'] as const;

/** Why a running turn ends early (spec §2.1, §2.2). */
export const TURN_ABORT_REASONS = ['user', 'time-limit', 'container-exited', 'memory'] as const;

/** Idle time in whole minutes, globally and per agent (spec §2.1, E56, E76). */
export const IDLE_MINUTES = { min: 5, max: 120, default: 20 } as const;

/**
 * Delays of the automatic retries after a start error, counted from the failure:
 * the first after 30 s, the second after 2 min; then no more (spec §2.2).
 */
export const START_RETRY_DELAYS_MS = [30_000, 120_000] as const;

export const MIB_PER_GIB = 1024;

/**
 * Memory limit per agent container in MiB: default 3 GiB, from 1.5 GiB up to the agent
 * budget in steps of 0.5 GiB (spec §8.4, E72).
 */
export const MEMORY_PER_CONTAINER_MIB = { min: 1536, step: 512, default: 3072 } as const;

/** Host RAM the system, nginx, server and launcher keep: 1.5 GiB plus 0.5 GiB buffer (E72). */
export const SYSTEM_RESERVE_MIB = 2048;

/** Agent containers that may run at the same time by default (spec §8.4). */
export const DEFAULT_MAX_RUNNING = 2;
