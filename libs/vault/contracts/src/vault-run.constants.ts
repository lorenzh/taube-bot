const MIB = 1024 * 1024;

/** Caps of `vault run` (spec §5.3). */
export const VAULT_RUN_LIMITS = {
  /** Spec §5.3: the time limit when `--timeout` is not given. */
  defaultTimeoutSeconds: 5 * 60,
  /** Spec §5.3: the longest time limit an agent may ask for. */
  maxTimeoutSeconds: 30 * 60,
  /** Spec §5.3: output passed back to the agent; the rest is cut off. */
  outputMaxBytes: 1 * MIB,
  /** `--env` bindings of one call. */
  envBindings: 32,
  /** Runs of one agent at the same time, sub-agents included; one per Taube session (§8.4). */
  concurrentPerAgent: 4,
  /** Characters of `cwd`, of a forwarded variable's value and of `TAUBE_DISPATCHER`. */
  pathChars: 4096,
  dispatcherChars: 256,
} as const;

/**
 * Variables of the agent's environment that `vault run` passes on (spec §5.3). `PATH` is not
 * among them: the process gets the image's `PATH`, so an agent cannot put a directory of its
 * own in front of the allowed program's.
 */
export const FORWARDED_ENV = ['DISPLAY', 'LANG', 'TERM', 'HOME'] as const;

/**
 * Programs that print the environment (spec §5.3 blocklist). The blocklist guards against
 * mistakes only; it is no security boundary.
 */
export const BLOCKED_PROGRAMS = ['printenv', 'env', 'set'] as const;

/** Exit code of `ta vault run` when the run itself failed or was refused. */
export const VAULT_RUN_FAILED_EXIT = 125;

/** Exit code of `ta vault run` when the server stopped the program at its time limit. */
export const VAULT_RUN_TIMEOUT_EXIT = 124;
