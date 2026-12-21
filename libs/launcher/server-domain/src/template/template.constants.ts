// The fixed container template (spec §8.1). Nothing here comes from a request.

/** Built on the host with `docker compose build agent`; never pulled (spec §10.3). */
export const AGENT_IMAGE = 'taube-bot/agent:current';

/** Docker network of agent and login containers (spec §1). */
export const AGENT_NETWORK = 'agents';

/** Labels the launcher puts on every container it creates. */
export const LABELS = {
  role: 'taube-bot.role',
  /** Hash of image ID and create body; a different hash means recreate (spec §3.3). */
  configHash: 'taube-bot.config-hash',
  /** Memory limit, so the budget check needs no inspect per container (spec §8.4). */
  memoryBytes: 'taube-bot.memory-bytes',
} as const;

/** Processes per container, sub-agents included; stops a fork bomb (spec §8.5). */
export const PIDS_LIMIT = 1024;

/** setuid binaries in the image cannot raise privileges. */
export const SECURITY_OPTIONS = ['no-new-privileges'] as const;

/** Per-start state such as the agent API token (spec §8.2); lost on stop. */
export const RUN_DIR = '/run/taube-bot';
const MIB = 1024 * 1024;
export const RUN_DIR_SIZE_BYTES = 16 * MIB;
export const RUN_DIR_MODE = 0o700;

/** Agent ID in agent containers, for the sub-agent dispatcher fallback (spec §9.5). */
export const AGENT_ID_ENV = 'TAUBE_BOT_AGENT_ID';
export const CLAUDE_TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN';
export const TIME_ZONE_ENV = 'TZ';
/** Marks every process of one exec, so `kill` finds them (see `kill-script.ts`). */
export const EXEC_ID_ENV = 'TAUBE_BOT_EXEC_ID';

/** A login container only idles; the login command runs through `exec` (spec §11.7). */
export const LOGIN_COMMAND = ['sleep', 'infinity'] as const;
