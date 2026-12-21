/**
 * Turn time limit (spec §2.4): a turn of the main agent is stopped after 2 h and shows
 * "abgebrochen (Zeitlimit)". The same value is Taube's `--queue-timeout-ms` of the dispatch.
 */
export const TURN_TIME_LIMIT_MS = 2 * 60 * 60_000;

/** After "Stopp" or the time limit, Taube gets this long to end the run before the chat gives up. */
export const STOP_GRACE_MS = 30_000;

/** How long a follow-up waits for the end of the run it continues before it starts anew. */
export const PREVIOUS_RUN_WAIT_MS = 30_000;

/** After the run ended, the live answer gets this long to read its last lines. */
export const READER_DRAIN_MS = 2000;

/** Attempts to read a run's end (`sessions wait`) before the turn counts as lost. */
export const WAIT_ATTEMPTS = 3;

/** Pause between two of those attempts. */
export const WAIT_RETRY_DELAY_MS = 5000;

/**
 * The restart reconcile looks for a run by its request ID this often, this far apart (about
 * 30 s): a dispatch of the old process may register only after the first `sessions list`.
 */
export const REQUEST_LOOKUP = { attempts: 7, delayMs: 5000 } as const;

/** Times a broken delta stream is opened again; each opens with a full snapshot. */
export const STREAM_RESTARTS = 3;

/** Messages read for the handover; notices and prompts the user did not write are skipped. */
export const HANDOVER_SCAN = 100;

/** Taube's failure code when the adapter cannot load the native session of a follow-up. */
export const LOAD_UNSUPPORTED = 'load_unsupported';
