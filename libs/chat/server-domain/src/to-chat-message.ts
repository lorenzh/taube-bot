import type { ChatDependencies } from './chat-dependencies';
import { cutAtCodePoint } from './turn/cut-text';
import { SESSION_TITLE_MAX, type ChatMessage, type WaitingEntry } from '@taube-bot/chat/contracts';
import type { ChatMessageRow } from '@taube-bot/chat/server-data';
import type { QueueEntry } from '@taube-bot/queue/contracts';

export function toChatMessage(row: ChatMessageRow): ChatMessage {
  return {
    id: row.id,
    agentId: row.agentId,
    chatSessionId: row.chatSessionId,
    role: row.role,
    kind: row.kind,
    requestId: row.requestId,
    text: row.text,
    status: row.status,
    abortReason: row.abortReason,
    errorCode: row.errorCode,
    tools: row.tools,
    omittedTools: row.omittedTools,
    taubeSessionId: row.taubeSessionId,
    turnNumber: row.turnNumber,
    createdAt: row.createdAt,
  };
}

export const toWaiting = ({ requestId, kind, content, createdAt }: QueueEntry): WaitingEntry => ({
  requestId,
  kind,
  content,
  createdAt,
});

/** Decorate a whole page with a single boundary query. Internal model history stays plain. */
export type SectionLookup = { readonly sessions: Pick<ChatDependencies['sessions'], 'sections'> };
export function timelineMessages(deps: SectionLookup, rows: ChatMessageRow[]) {
  const first = rows[0];
  if (!first) return [];
  const sections = new Map(
    deps.sessions
      .sections(
        first.agentId,
        rows.map((m) => m.id),
      )
      .map((row) => [row.id, row]),
  );
  return rows.map((row) => {
    const dto = toChatMessage(row);
    const boundary = sections.get(row.id);
    if (!boundary) return dto;
    return {
      ...dto,
      section: {
        title:
          cutAtCodePoint(boundary.title.replace(/\s+/gu, ' ').trim(), SESSION_TITLE_MAX) ||
          '#' + row.chatSessionId,
        previousMessageId: boundary.previousMessageId,
      },
    };
  });
}

export function timelineMessage(deps: SectionLookup, row: ChatMessageRow) {
  return timelineMessages(deps, [row])[0] ?? toChatMessage(row);
}
