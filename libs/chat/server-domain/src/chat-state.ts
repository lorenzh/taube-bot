import { targetOf } from './turn/session-plan';
import {
  CHAT_STATE_WAITING_MAX,
  type ChatContainer,
  type ChatState,
} from '@taube-bot/chat/contracts';
import type { ChatSessionRow } from '@taube-bot/chat/server-data';
import type { ChatAgent, ChatDependencies } from './chat-dependencies';
import { toChatContainer } from './container-view';
import { toWaiting } from './to-chat-message';
import type { TurnRegistry } from './turn/active-turns';

const MS_PER_MINUTE = 60_000;

/**
 * A pause (E4): the container was stopped since the last message, or the last message is
 * older than the idle time. A start since the session's last run counts as a stop.
 */
export function isPaused(
  deps: ChatDependencies,
  agent: ChatAgent,
  session: ChatSessionRow,
): boolean {
  const last = deps.messages.newestFirst({
    agentId: agent.id,
    chatSessionId: session.id,
    limit: 1,
  })[0];
  if (last === undefined) return false;
  const idleMs = deps.idleMinutesOf(agent) * MS_PER_MINUTE;
  if (deps.clock.now().getTime() - Date.parse(last.createdAt) >= idleMs) return true;
  const status = deps.runtime.status(agent.id);
  if (status.state !== 'ready' && status.state !== 'working') return true;
  return deps.sessions.lastRun(session.id)?.startId !== status.startId;
}

/** The session the next message continues, if any (spec §9.4). */
function openSession(deps: ChatDependencies, agent: ChatAgent) {
  const latest = deps.sessions.latestSession(agent.id);
  const open = latest?.closedAt === null && latest.backend === agent.backend;
  return open ? latest : undefined;
}

/**
 * The output belongs to a failed start. A crash of a running container (`during: 'run'`)
 * leaves the output of an earlier, successful setup, which says nothing about the crash.
 */
function setupOutputOf(deps: ChatDependencies, agent: ChatAgent, container: ChatContainer) {
  const failedStart = container.state === 'error' && container.during === 'start';
  return failedStart ? [...deps.runtime.setupOutput(agent.id)] : [];
}

function running(deps: ChatDependencies, turns: TurnRegistry, agent: ChatAgent) {
  const sent = deps.queue.listSent().find((entry) => entry.agentId === agent.id);
  const active = turns.active(agent.id);
  const runningRequestId = active?.entry.requestId ?? sent?.requestId ?? null;
  return { runningRequestId, runningSessionId: active?.chatSessionId ?? null };
}

/** What the chat shows above the input field (spec §9.4, §11.1). */
export function chatState(
  deps: ChatDependencies,
  turns: TurnRegistry,
  agent: ChatAgent,
): ChatState {
  const session = openSession(deps, agent);
  // Only the first entries are read; the rest are counted (spec §11.1).
  const waiting = deps.queue.waitingPage(agent.id, CHAT_STATE_WAITING_MAX);
  const { runningRequestId, runningSessionId } = running(deps, turns, agent);
  const container = toChatContainer(deps.runtime.status(agent.id));
  const busy = waiting.total > 0 || runningRequestId !== null;
  const paused = session !== undefined && !busy && isPaused(deps, agent, session);
  return {
    agentId: agent.id,
    paused,
    chatSessionId: session?.id ?? null,
    runningRequestId,
    runningSessionId,
    waiting: waiting.entries.map((entry) => ({
      ...toWaiting(entry),
      chatSessionId: entry.kind === 'routine' ? undefined : targetOf(deps, entry),
    })),
    waitingTotal: waiting.total,
    containersAvailable: deps.containersAvailable(),
    container,
    setupOutput: setupOutputOf(deps, agent, container),
  };
}
