import type { ChatRunRow, ChatSessionRow } from '@taube-bot/chat/server-data';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { ChatAgent, ChatDependencies } from '../chat-dependencies';
import { HANDOVER_SCAN } from '../chat.constants';
import { buildHandover } from './handover';
import { toChatMessage } from '../to-chat-message';

/** How a turn reaches its session (spec §9.4). */
export type SessionPlan =
  /** `dispatch --session` with the last Taube ID of the chain. */
  | { readonly kind: 'continue'; readonly chatSessionId: number; readonly from: ChatRunRow }
  /** A new session; its first prompt carries the handover when there is history. */
  | { readonly kind: 'new'; readonly chatSessionId: number; readonly handover: string | undefined };

/** The chain's last run that Taube registered, when the session may go on. */
function continuable(
  deps: ChatDependencies,
  agent: ChatAgent,
  entry: QueueEntry,
  session: ChatSessionRow | undefined,
): ChatRunRow | undefined {
  if (session === undefined || session.backend !== agent.backend) return undefined;
  // A feedback turn always continues the chain, even after "Neu beginnen" (spec §9.4).
  if (session.closedAt !== null && entry.kind !== 'subagent') return undefined;
  const last = deps.sessions.lastRun(session.id);
  return last?.taubeSessionId === null ? undefined : last;
}

/** The history for the handover: the newest messages, without those of this entry. */
export function handoverFor(deps: ChatDependencies, entry: QueueEntry): string | undefined {
  const rows = deps.messages.newestFirst({ agentId: entry.agentId, limit: HANDOVER_SCAN });
  const history = rows
    .filter((row) => row.requestId !== entry.requestId)
    .map((row) => toChatMessage(row));
  return buildHandover(history);
}

/** Closes the agent's sessions and opens one on its current backend. */
export function openNewSession(
  deps: ChatDependencies,
  agent: ChatAgent,
  entry: QueueEntry,
): SessionPlan {
  if (entry.kind === 'routine' || entry.feedbackSession?.startsWith('routine:')) {
    const session = deps.sessions.insertSession({
      agentId: agent.id,
      backend: agent.backend,
      startedAt: deps.clock.now().toISOString(),
      routineRequestId: entry.requestId,
    });
    return { kind: 'new', chatSessionId: session.id, handover: undefined };
  }
  const handover = handoverFor(deps, entry);
  const now = deps.clock.now().toISOString();
  deps.sessions.closeSessions(agent.id, now);
  const session = deps.sessions.insertSession({
    agentId: agent.id,
    backend: agent.backend,
    startedAt: now,
  });
  return { kind: 'new', chatSessionId: session.id, handover };
}

/**
 * Continues the chain, or starts a new session: the first turn, a message sent with
 * "Neu beginnen", after "Neue Session", and after a backend change, which forces
 * "Neu beginnen" (spec §9.4).
 */
export function planSession(
  deps: ChatDependencies,
  agent: ChatAgent,
  entry: QueueEntry,
): SessionPlan {
  if (entry.kind === 'routine') return openNewSession(deps, agent, entry);
  if (entry.feedbackSession?.startsWith('routine:')) {
    const chatSessionId = Number(entry.feedbackSession.slice('routine:'.length));
    const from = deps.sessions.lastRun(chatSessionId);
    if (from?.agentId === agent.id && from.taubeSessionId !== null)
      return { kind: 'continue', chatSessionId, from };
    return openNewSession(deps, agent, entry);
  }
  // "Neu beginnen" of this very message; the mark is used up here (spec §9.4).
  if (deps.newSessionRequests.take(entry.requestId)) return openNewSession(deps, agent, entry);
  const session = deps.sessions.latestSession(agent.id);
  const from = continuable(deps, agent, entry, session);
  if (session !== undefined && from !== undefined) {
    return { kind: 'continue', chatSessionId: session.id, from };
  }
  return openNewSession(deps, agent, entry);
}
