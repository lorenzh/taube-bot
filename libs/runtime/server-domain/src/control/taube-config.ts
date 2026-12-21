/** Every ACP kind, allowed without asking (spec §8.3). */
const ALLOWED_KINDS = [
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
] as const;

/** The most permissive session mode of each adapter (spec §10.2, U5). */
const SESSION_MODES = { claude: 'acceptEdits', codex: 'workspace-write' } as const;

/** How long a sub-agent waits for a free Taube slot before `queue_timeout` (spec §10.2). */
export const SUBAGENT_QUEUE_TIMEOUT_MS = 600_000;

export interface TaubeConfigInput {
  /** Taube sessions per container (spec §8.4). */
  readonly maxSessions: number;
  /** Grok's session mode from the settings; unset until it is measured (U5). */
  readonly grokSessionMode: string | undefined;
}

const set = (key: string, value: string) => ['taube', 'config', 'set', key, value];
const sessionMode = (mode: string) => JSON.stringify({ sessionMode: mode });

/**
 * `taube config set` commands the server runs before the setup at every start (spec §3.4,
 * §10.2, E51): sub-agents that an agent dispatches without flags run without approvals. Each
 * command is idempotent.
 */
export function taubeConfigCommands({ maxSessions, grokSessionMode }: TaubeConfigInput) {
  return [
    set('defaults.permissionMode', 'deny'),
    set('defaults.allow', ALLOWED_KINDS.join(',')),
    set('defaults.targets.claude', sessionMode(SESSION_MODES.claude)),
    set('defaults.targets.codex', sessionMode(SESSION_MODES.codex)),
    ...(grokSessionMode === undefined
      ? []
      : [set('defaults.targets.grok', sessionMode(grokSessionMode))]),
    set('maxSessions', String(maxSessions)),
    set('queueTimeoutMs', String(SUBAGENT_QUEUE_TIMEOUT_MS)),
  ];
}
