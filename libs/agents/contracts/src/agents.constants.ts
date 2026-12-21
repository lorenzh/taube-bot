/** ID of the built-in orchestrator; no other agent can take it (spec §9.1). */
export const TAUBE_AGENT_ID = 'taube';

/** Display name of the built-in agent at its first start. */
export const TAUBE_AGENT_NAME = 'Taube';

/** Coding agents an agent can run on (spec §9.1). */
export const BACKENDS = ['claude', 'codex', 'grok'] as const;

/**
 * How an agent works (spec §9.1, §9.5, E45): `orchestrator` delegates to sub-agents,
 * `self` does the work itself. The spec calls the second mode `selbst`.
 */
export const WORKING_MODES = ['orchestrator', 'self'] as const;

/** A new agent works as orchestrator (spec §9.1). */
export const DEFAULT_WORKING_MODE = 'orchestrator';

/** Range of an idle time in minutes, globally and per agent (spec §2.1, §9.1, E76). */
export const IDLE_MINUTES = { min: 5, max: 120 } as const;

/** Size limit of each instruction layer in UTF-8 bytes (spec §9.3). */
export const INSTRUCTION_MAX_BYTES = 16 * 1024;

/** Size limit of an agent's setup script in UTF-8 bytes, like an instruction layer. */
export const SETUP_SCRIPT_MAX_BYTES = 16 * 1024;

/** Shape of an agent ID: lowercase letters and digits joined by single dashes (spec §9.1). */
export const AGENT_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Longest display name; the ID slug is derived from it. */
export const AGENT_NAME_MAX_LENGTH = 64;

/** Longest model or effort ID; real values come from the backend's model probe (spec §10.2). */
export const MODEL_ID_MAX_LENGTH = 128;

/**
 * First line of every prompt the server sends to an orchestrator's main run (spec §9.5). The
 * orchestrator rules in `/workspace/AGENTS.md` apply only under it; the spec's German wording
 * `Assistant: Hauptagent` became this English line.
 */
export const MAIN_AGENT_HEADER = 'Taube-Bot: main agent';

/** First line of a sub-agent task; the server reads the sub-agent's title from it (spec §9.5, E71). */
export const SUBAGENT_TITLE_PREFIX = 'Title:';

/** The two setup scripts of a start, in the order they run (spec §3.4). */
export const SETUP_KINDS = ['global', 'agent'] as const;

/** Time limit of one setup script run (spec §3.4). */
export const SETUP_TIME_LIMIT_MS = 15 * 60_000;
