import type { ChatRunRow } from '@taube-bot/chat/server-data';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { ChatAgent, ChatDependencies } from '../chat-dependencies';
import { HANDOVER_SCAN } from '../chat.constants';
import { buildHandover } from './handover';
import { toChatMessage } from '../to-chat-message';

export type SessionPlan =
  | { readonly kind: 'continue'; readonly chatSessionId: number; readonly from: ChatRunRow }
  | {
      readonly kind: 'new';
      readonly fresh?: boolean;
      readonly chatSessionId: number;
      readonly handover: string | undefined;
    };

/** A new backend run for the SAME conversation if the backend cannot resume it. */
export function recoverSession(
  deps: ChatDependencies,
  entry: QueueEntry,
  chatSessionId: number,
): SessionPlan {
  const rows = deps.messages.newestFirst({
    agentId: entry.agentId,
    chatSessionId,
    limit: HANDOVER_SCAN,
  });
  const history = rows.filter((row) => row.requestId !== entry.requestId).map(toChatMessage);
  return { kind: 'new', chatSessionId, handover: buildHandover(history) };
}

function fresh(deps: ChatDependencies, agent: ChatAgent, entry: QueueEntry): SessionPlan {
  const startedAt = deps.clock.now().toISOString();
  const routine = entry.kind === 'routine' || entry.feedbackSession?.startsWith('routine:');
  if (!routine) deps.sessions.closeSessions(agent.id, startedAt);
  const session = deps.sessions.insertSession({
    agentId: agent.id,
    backend: agent.backend,
    startedAt,
    withoutMemory: deps.newSessionRequests.isPrivate(entry.requestId),
    ...(routine ? { routineRequestId: entry.requestId } : {}),
  });
  return { kind: 'new', fresh: true, chatSessionId: session.id, handover: undefined };
}

export function targetOf(deps: ChatDependencies, entry: QueueEntry) {
  if (entry.kind === 'routine') return null;
  const feedback = entry.feedbackSession?.match(/^(?:chat|routine):(\d+)$/u);
  if (feedback) return Number(feedback[1]);
  return deps.newSessionRequests.target(entry.requestId);
}

/** The request, not the agent's currently open session, owns the selection while queued. */
function chooseSession(deps: ChatDependencies, agent: ChatAgent, entry: QueueEntry): SessionPlan {
  const id = targetOf(deps, entry);
  if (id === null) return fresh(deps, agent, entry);
  const session =
    id === undefined ? deps.sessions.latestSession(agent.id) : deps.sessions.session(agent.id, id);
  if (!session || session.backend !== agent.backend) return fresh(deps, agent, entry);
  if (entry.kind === 'message' && session.closedAt !== null) {
    if (id === undefined) return fresh(deps, agent, entry);
    deps.sessions.closeSessions(agent.id, deps.clock.now().toISOString());
    deps.sessions.reopen(agent.id, id);
  }
  const from = deps.sessions.lastRun(session.id);
  if (!from || from.taubeSessionId === null) return recoverSession(deps, entry, session.id);
  return { kind: 'continue', chatSessionId: session.id, from };
}

export function planSession(
  deps: ChatDependencies,
  agent: ChatAgent,
  entry: QueueEntry,
): SessionPlan {
  return deps.newSessionRequests.transaction(() => {
    const plan = chooseSession(deps, agent, entry);
    // Keep the concrete id through a restart between session creation and the run record.
    if (entry.kind === 'message') {
      deps.newSessionRequests.remove(entry.requestId);
      deps.newSessionRequests.add(entry.requestId, agent.id, entry.createdAt, plan.chatSessionId);
    }
    return plan;
  });
}
