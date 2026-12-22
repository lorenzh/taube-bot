import type { Backend } from '@taube-bot/agents/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { and, desc, eq, isNull } from 'drizzle-orm';
import {
  chatRuns,
  chatSessions,
  type ChatRunRow,
  type ChatSessionRow,
  type NewChatRunRow,
} from './chat-sessions.schema';

export interface NewChatSession {
  readonly withoutMemory?: boolean;
  readonly routineRequestId?: RequestId;
  readonly agentId: AgentId;
  readonly backend: Backend;
  readonly startedAt: string;
}

/** Chat sessions and the chain of Taube runs in each (spec §9.4). */
import { historyQueries, type HistoryQueries } from './history-queries';
export interface ChatSessionRepository extends HistoryQueries {
  routineRoot(id: number): RequestId | null;
  chainOf(agentId: AgentId, id: TaubeSessionId): number | undefined;
  insertSession(session: NewChatSession): ChatSessionRow;
  /** The active conversation or, if none is open, the newest closed one. */
  latestSession(agentId: AgentId): ChatSessionRow | undefined;
  /** Closes the agent's open sessions; the next turn starts a new one. */
  closeSessions(agentId: AgentId, closedAt: string): void;
  insertRun(run: NewChatRunRow): ChatRunRow;
  /** Records the Taube session ID of the receipt. */
  attachRun(taubeRequestId: RequestId, taubeSessionId: TaubeSessionId): void;
  markRunEnded(taubeRequestId: RequestId): void;
  /** The newest run of the session: the end of its chain. */
  lastRun(chatSessionId: number): ChatRunRow | undefined;
  /** Runs of a queue entry, oldest first; after a restart they name the runs to find (§2.4). */
  runsOfEntry(queueRequestId: RequestId): ChatRunRow[];
  findRunByTaubeRequestId(taubeRequestId: RequestId): ChatRunRow | undefined;
}

type SessionQueries = Pick<
  ChatSessionRepository,
  'insertSession' | 'latestSession' | 'closeSessions'
>;

function sessionQueries(db: Database): SessionQueries {
  return {
    insertSession: (session) => db.insert(chatSessions).values(session).returning().get(),
    latestSession: (agentId) =>
      db
        .select()
        .from(chatSessions)
        .where(and(eq(chatSessions.agentId, agentId), isNull(chatSessions.routineRequestId)))
        .orderBy(desc(isNull(chatSessions.closedAt)), desc(chatSessions.id))
        .get(),
    closeSessions(agentId, closedAt) {
      db.update(chatSessions)
        .set({ closedAt })
        .where(and(eq(chatSessions.agentId, agentId), isNull(chatSessions.closedAt)))
        .run();
    },
  };
}

function runQueries(
  db: Database,
): Omit<ChatSessionRepository, keyof SessionQueries | keyof HistoryQueries> {
  const byTaubeRequest = (taubeRequestId: RequestId) => eq(chatRuns.taubeRequestId, taubeRequestId);
  return {
    routineRoot: (id) =>
      db.select().from(chatSessions).where(eq(chatSessions.id, id)).get()?.routineRequestId ?? null,
    chainOf: (agentId, id) =>
      db
        .select({ id: chatRuns.chatSessionId })
        .from(chatRuns)
        .where(and(eq(chatRuns.agentId, agentId), eq(chatRuns.taubeSessionId, id)))
        .get()?.id,
    insertRun: (run) => db.insert(chatRuns).values(run).returning().get(),
    attachRun(taubeRequestId, taubeSessionId) {
      db.update(chatRuns).set({ taubeSessionId }).where(byTaubeRequest(taubeRequestId)).run();
    },
    markRunEnded(taubeRequestId) {
      db.update(chatRuns).set({ ended: true }).where(byTaubeRequest(taubeRequestId)).run();
    },
    lastRun: (chatSessionId) =>
      db
        .select()
        .from(chatRuns)
        .where(eq(chatRuns.chatSessionId, chatSessionId))
        .orderBy(desc(chatRuns.seq))
        .get(),
    runsOfEntry: (queueRequestId) =>
      db
        .select()
        .from(chatRuns)
        .where(eq(chatRuns.queueRequestId, queueRequestId))
        .orderBy(chatRuns.seq)
        .all(),
    findRunByTaubeRequestId: (taubeRequestId) =>
      db.select().from(chatRuns).where(byTaubeRequest(taubeRequestId)).get(),
  };
}

export function createChatSessionRepository(db: Database): ChatSessionRepository {
  return { ...historyQueries(db), ...sessionQueries(db), ...runQueries(db) };
}
