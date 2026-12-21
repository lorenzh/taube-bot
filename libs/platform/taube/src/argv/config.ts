import {
  ALLOWED_TOOL_KINDS,
  FIXED_SESSION_MODES,
  PERMISSION_MODE,
  SUBAGENT_QUEUE_TIMEOUT_MS,
  TAUBE_COMMAND,
  type TaubeBackend,
} from '../taube.constants';

export interface ConfigSettings {
  /** `maxSessions` of the Taube home; a setting, 4 by default (spec §10.2). */
  readonly maxSessions: number;
  /** Set only when the Grok mode setting has a value. */
  readonly grokSessionMode?: string | undefined;
}

const set = (key: string, value: string): string[] => [TAUBE_COMMAND, 'config', 'set', key, value];

const sessionModeOf = (backend: TaubeBackend, sessionMode: string): string[] =>
  set(`defaults.targets.${backend}`, JSON.stringify({ sessionMode }));

/**
 * The `taube config set` calls of an agent container, run before the setup script
 * (spec §3.4, §10.2). They repeat the flags of every server dispatch, so the
 * sub-agents an agent starts without extra flags run without approvals too (E51).
 */
export function configArgvs({ maxSessions, grokSessionMode }: ConfigSettings): string[][] {
  return [
    set('defaults.permissionMode', PERMISSION_MODE),
    set('defaults.allow', ALLOWED_TOOL_KINDS.join(',')),
    sessionModeOf('claude', FIXED_SESSION_MODES.claude),
    sessionModeOf('codex', FIXED_SESSION_MODES.codex),
    ...(grokSessionMode === undefined ? [] : [sessionModeOf('grok', grokSessionMode)]),
    set('maxSessions', String(maxSessions)),
    set('queueTimeoutMs', String(SUBAGENT_QUEUE_TIMEOUT_MS)),
  ];
}

/** The values a dispatch to this backend resolves to (JSON). */
export const effectiveConfigArgv = (backend: TaubeBackend): string[] => [
  TAUBE_COMMAND,
  'config',
  'list',
  '--effective',
  '--target',
  backend,
  '--output',
  'json',
];

export const configGetArgv = (key: string): string[] => [
  TAUBE_COMMAND,
  'config',
  'get',
  key,
  '--output',
  'json',
];
