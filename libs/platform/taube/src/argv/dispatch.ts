import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import {
  ALLOWED_TOOL_KINDS,
  FIXED_SESSION_MODES,
  PERMISSION_MODE,
  TAUBE_COMMAND,
  TURN_QUEUE_TIMEOUT_MS,
  WORKSPACE_DIR,
} from '../taube.constants';
import { identityArgs } from './scope';

/** Grok's session mode is a setting (spec §10.2, U5); the others have a fixed one. */
export type DispatchTarget =
  | { readonly backend: 'claude' }
  | { readonly backend: 'codex' }
  | { readonly backend: 'grok'; readonly sessionMode: string };

export interface NewSessionInput {
  readonly agentId: AgentId;
  readonly skillTools?: boolean | undefined;
  readonly memoryTools?: boolean | undefined;
  readonly target: DispatchTarget;
  /** ID of the queue entry; Taube finds the run again by it (spec §2.4). */
  readonly requestId: RequestId;
  /** Only when set on the agent (E70). */
  readonly model?: string | undefined;
  readonly effort?: string | undefined;
}

export interface FollowUpInput {
  readonly agentId: AgentId;
  /** Last Taube ID of the chat chain (spec §9.4). */
  readonly sessionId: TaubeSessionId;
  readonly requestId: RequestId;
}

const QUEUE_TIMEOUT = ['--queue-timeout-ms', String(TURN_QUEUE_TIMEOUT_MS)];

function sessionModeOf(target: DispatchTarget): string {
  return target.backend === 'grok' ? target.sessionMode : FIXED_SESSION_MODES[target.backend];
}

function selectionArgs({ model, effort }: Pick<NewSessionInput, 'model' | 'effort'>): string[] {
  return [
    ...(model === undefined ? [] : ['--model', model]),
    ...(effort === undefined ? [] : ['--effort', effort]),
  ];
}

function mcpArgs(name: 'memory' | 'skills' | 'browser' | 'computer', enabled?: boolean): string[] {
  return enabled
    ? [
        '--mcp-server',
        JSON.stringify({
          name,
          command: '/usr/local/bin/ta',
          args: [name, 'mcp'],
          env: [],
        }),
      ]
    : [];
}

const allowArgs = (): string[] => ALLOWED_TOOL_KINDS.flatMap((kind) => ['--allow', kind]);

/**
 * `taube dispatch <backend> …` for a new session; the prompt goes to stdin (spec §10.2).
 * Exactly one mode flag, `--session-mode`, never `--accept-edits`: Taube maps that only
 * for registry or managed adapters and fails for Codex from `PATH` with `mode_unavailable`.
 */
export function newSessionArgv(input: NewSessionInput): string[] {
  return [
    TAUBE_COMMAND,
    'dispatch',
    input.target.backend,
    ...selectionArgs(input),
    ...mcpArgs('memory', input.memoryTools),
    ...mcpArgs('skills', input.skillTools),
    // Desktop servers check the container policy before allowing automation.
    ...mcpArgs('browser', input.skillTools),
    ...mcpArgs('computer', input.skillTools),
    '--detach',
    '--request-id',
    input.requestId,
    ...identityArgs(input.agentId),
    '--cwd',
    WORKSPACE_DIR,
    '--installed-only',
    ...QUEUE_TIMEOUT,
    '--permission-mode',
    PERMISSION_MODE,
    ...allowArgs(),
    '--session-mode',
    sessionModeOf(input.target),
  ];
}

/**
 * `taube dispatch --session <id> …`; Taube keeps the rights and the session mode of the run.
 * `--output json` makes a failure print its JSON: only there does `promptDelivered: null`
 * say that the prompt was sent without a receipt.
 */
export function followUpArgv(input: FollowUpInput): string[] {
  return [
    TAUBE_COMMAND,
    'dispatch',
    '--session',
    input.sessionId,
    '--detach',
    '--request-id',
    input.requestId,
    '--output',
    'json',
    ...QUEUE_TIMEOUT,
    ...identityArgs(input.agentId),
  ];
}
