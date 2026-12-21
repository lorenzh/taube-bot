import type { AgentId } from '@taube-bot/shared/contracts';
import { CALLER_HARNESS, DISPATCHER_PREFIX } from '../taube.constants';

/**
 * Which sessions a command reads or acts on (spec §10.2): the runs of one dispatcher,
 * or every session in the container. A sub-agent has the dispatcher of its record, or
 * `--all` when the record has none.
 */
export type Scope =
  { readonly kind: 'all' } | { readonly kind: 'dispatcher'; readonly dispatcher: string };

export const ALL_SCOPE: Scope = { kind: 'all' };

export const dispatcherOf = (agentId: AgentId): string => `${DISPATCHER_PREFIX}:${agentId}`;

/** The runs of the main agent. */
export const mainScope = (agentId: AgentId): Scope => ({
  kind: 'dispatcher',
  dispatcher: dispatcherOf(agentId),
});

/** A sub-agent's scope from the `taube_scope` of its record; null reads as no dispatcher. */
export const subagentScope = (dispatcher: string | null): Scope =>
  dispatcher === null ? ALL_SCOPE : { kind: 'dispatcher', dispatcher };

export function scopeArgs(scope: Scope): string[] {
  return scope.kind === 'all' ? ['--all'] : ['--dispatcher', scope.dispatcher];
}

/** Flags that tie a dispatch to its agent, so no call ends with `caller_required`. */
export function identityArgs(agentId: AgentId): string[] {
  return [
    '--dispatcher',
    dispatcherOf(agentId),
    '--caller-harness',
    CALLER_HARNESS,
    '--caller-session-id',
    agentId,
  ];
}
