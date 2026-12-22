import { cutAtCodePoint } from './turn/cut-text';
import {
  SESSION_TITLE_MAX,
  CHAT_ERROR,
  CHAT_PAGE_SIZE,
  type ChatSessionPage,
} from '@taube-bot/chat/contracts';
import { ok, err, type AgentId, type Result } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from './chat-dependencies';

export interface SessionHistory {
  sessions(agent: AgentId, offset: number): ChatSessionPage;
  renameSession(
    agent: AgentId,
    id: number,
    title: string,
  ): Result<undefined, typeof CHAT_ERROR.sessionNotFound>;
  deleteSession(
    agent: AgentId,
    id: number,
    keepMemories?: boolean,
  ): Result<undefined, typeof CHAT_ERROR.sessionNotFound | typeof CHAT_ERROR.sessionBusy>;
}

export function sessionHistory(deps: ChatDependencies): SessionHistory {
  const repo = deps.sessions;
  return {
    sessions(agent, offset) {
      const backend = deps.findAgent(agent)?.backend;
      const rows = repo.history(agent, offset, CHAT_PAGE_SIZE + 1);
      const sessions = rows
        .slice(0, CHAT_PAGE_SIZE)
        .map(({ backend: original, routineRequestId, title, ...row }) => ({
          ...row,
          memoryCount: deps.context?.store.countForSession(agent, row.chatSessionId) ?? 0,
          title:
            cutAtCodePoint(title.replace(/\s+/gu, ' ').trim(), SESSION_TITLE_MAX) ||
            '#' + row.chatSessionId,
          canResume: original === backend && routineRequestId === null,
        }));
      return {
        sessions,
        nextOffset: rows.length > CHAT_PAGE_SIZE ? offset + CHAT_PAGE_SIZE : null,
      };
    },
    renameSession: (agent, id, title) =>
      repo.rename(agent, id, title) ? ok(undefined) : err(CHAT_ERROR.sessionNotFound),
    deleteSession: (agent, id, keep = false) =>
      deps.newSessionRequests.transaction(() => {
        if (!repo.session(agent, id)) return err(CHAT_ERROR.sessionNotFound);
        if (
          deps.queue.waitingPage(agent, 1).total ||
          deps.queue.listSent().some((e) => e.agentId === agent)
        )
          return err(CHAT_ERROR.sessionBusy);
        if (deps.onSessionDelete?.(agent, id) === false) return err(CHAT_ERROR.sessionBusy);
        deps.context?.store.removeSession(agent, id, keep);
        repo.deleteSession(agent, id);
        return ok(undefined);
      }),
  };
}
