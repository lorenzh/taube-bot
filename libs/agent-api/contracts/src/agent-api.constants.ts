/** Where the agent API mounts its routes on the agent port (spec §8.2). */
export const AGENT_API_BASE_PATH = '/agent/v1';

/** Routes below `AGENT_API_BASE_PATH`. `ta` and the server both build their URLs from these. */
export const AGENT_API_PATH = {
  notify: '/notify',
  live: '/live',
  subagents: '/subagents',
  skills: '/skills',
  memory: '/memory',
  routines: '/routines',
  vault: '/vault',
  /** `ta vault run` (spec §5.3); the answer is a stream of `VaultRunFrame` lines. */
  vaultRun: '/vault-run',
  agents: '/agents',
  chat: '/chat',
  globalInstructions: '/global/instructions',
  globalSetup: '/global/setup',
} as const;

/** Content type of the `vault run` answer: one JSON object per line. */
export const AGENT_API_STREAM_CONTENT_TYPE = 'application/x-ndjson';

/** The token travels as `Authorization: Bearer <token>`; no other header carries it. */
export const AGENT_TOKEN_SCHEME = 'Bearer';

const KIB = 1024;

/** Caps of the agent API: a call over one is refused whole, never cut. */
export const AGENT_API_LIMITS = {
  /**
   * Characters of a token. The server issues 43 (32 random bytes in base64url); a longer
   * header is refused before it is hashed, so an agent cannot make the server hash megabytes.
   */
  tokenMaxLength: 128,
  /** Spec §4.2: `ta notify` calls per agent and hour, sub-agents included. */
  notifyPerHour: 30,
  notifyWindowMs: 60 * 60 * 1000,
  /** Characters of a notification; the push shows at most 100 of them (E22). */
  notifyTextChars: 500,
  /** Body caps per route group, with room for JSON escapes (up to six bytes per character). */
  proposalBodyBytes: 256 * KIB,
  notifyBodyBytes: 8 * KIB,
  vaultBodyBytes: 256 * KIB,
  /**
   * `ta vault run`: above the audit's 64 KiB of argv with JSON escapes, so a command over the
   * audit's limit still arrives and is refused with a "run-rejected" event.
   */
  vaultRunBodyBytes: 512 * KIB,
  /** Routes that take no body yet; anything above is refused. */
  emptyBodyBytes: 1 * KIB,
  /** `ta chat history`: messages per call, and the text of each cut at `historyTextChars`. */
  historyDefaultLimit: 10,
  historyMaxLimit: 20,
  historyTextChars: 4000,
} as const;

/** What `ta` reads from its container (spec §4.1, §8.2). */
export const AGENT_API_CLIENT = {
  /** Address of the agent API; the image sets it, `ta` falls back to the Compose service. */
  addressEnv: 'TAUBE_BOT_API',
  defaultAddress: 'http://server:8081',
  /** The token file the server writes at every container start, mode 0400 (spec §8.2). */
  tokenFile: '/run/taube-bot/token',
  /** For tests and tools that keep the token elsewhere; the token itself never goes in an env. */
  tokenFileEnv: 'TAUBE_BOT_TOKEN_FILE',
  /** A call that takes longer is given up (the server answers in milliseconds). */
  timeoutMs: 30_000,
  /** Inspection and download can each take up to 55 seconds. */
  skillsTimeoutMs: 120_000,
  /** An answer over this many bytes is refused. */
  responseMaxBytes: 8 * 1024 * 1024,
} as const;
