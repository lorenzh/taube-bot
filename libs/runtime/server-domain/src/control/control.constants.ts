/** tmpfs of an agent container (spec §3.2, §8.2). */
export const RUN_DIR = '/run/taube-bot';

/** The container token, mode 0400, which `ta` sends to the agent API (spec §8.2). */
export const TOKEN_PATH = `${RUN_DIR}/token`;

/** JSON lines of the start script (spec §2.2). */
export const PHASES_PATH = `${RUN_DIR}/phases.jsonl`;

/** CPUs per agent container (spec §8.4). */
export const CPUS_PER_CONTAINER = 2;

/** Taube sessions per container by default: the main agent plus 3 sub-agents (spec §8.4). */
export const DEFAULT_MAX_SESSIONS = 4;

/** How long the start script may take to report `init-done` (spec §2.2). */
export const INIT_TIMEOUT_MS = 2 * 60_000;

/** Time limit of a short exec: writing the token, one `taube config set`. */
export const EXEC_TIMEOUT_MS = 60_000;

/**
 * Time an exec gets after `kill TERM` before `kill KILL`, and after that before the server
 * closes the connection and gives up on it. The process may still run then; stopping the
 * container ends it for sure.
 */
export const KILL_GRACE_MS = 10_000;

/** Wait before the launcher event stream is opened again after it ended. */
export const EVENTS_RECONNECT_DELAY_MS = 5_000;

/** Lines of setup output the chat can show (spec §2.2). */
export const SETUP_OUTPUT_LINES = 200;

/** A longer output line is cut, so output without line breaks stays bounded. */
export const OUTPUT_LINE_MAX_CHARS = 4096;

/**
 * Attempts of a stop before the server gives up; a container still running after them is
 * stopped before its next start (spec §2.1).
 */
export const STOP_ATTEMPTS = 3;
