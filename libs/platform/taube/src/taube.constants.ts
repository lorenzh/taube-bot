import type { ToolKind } from '@losoft/taube/contract';

/** The executable in the agent image (spec §10.3). */
export const TAUBE_COMMAND = 'taube';

/** Backends Taube dispatches to; the target ID of `taube dispatch` is the backend's name. */
export const TAUBE_BACKENDS = ['claude', 'codex', 'grok'] as const;
export type TaubeBackend = (typeof TAUBE_BACKENDS)[number];

/** Dispatcher of a main agent run is `taube-bot:<agent-id>` (spec §10.2). */
export const DISPATCHER_PREFIX = 'taube-bot';

/** Caller identity that keeps a dispatch from ending with `caller_required` (spec §10.2). */
export const CALLER_HARNESS = 'taube-bot';

export const WORKSPACE_DIR = '/workspace';

/** Turn time limit: a main agent run that Taube queues must outlast the sub-agents' wait (spec §10.2). */
export const TURN_QUEUE_TIMEOUT_MS = 7_200_000;

/** How long a sub-agent waits for a free Taube slot (`queueTimeoutMs`, spec §10.2). */
export const SUBAGENT_QUEUE_TIMEOUT_MS = 600_000;

/** Every ACP tool kind is allowed: the container is the boundary (spec §8.3, E3). */
export const ALLOWED_TOOL_KINDS = [
  'read',
  'edit',
  'delete',
  'move',
  'search',
  'execute',
  'think',
  'fetch',
  'switch_mode',
  'other',
] as const satisfies readonly ToolKind[];

export const PERMISSION_MODE = 'deny';

/**
 * The most permissive session mode per backend, always set with `--session-mode`
 * (spec §10.2): `--accept-edits` fails for Codex with an adapter from `PATH`.
 * Grok's mode is a setting and open until U5 is measured, so it is not here.
 */
export const FIXED_SESSION_MODES = {
  claude: 'acceptEdits',
  codex: 'workspace-write',
} as const;

/** Taube releases this library was written and tested against (spec §10.3). */
export const TESTED_TAUBE_VERSIONS = ['0.8.1-next.270'] as const;
