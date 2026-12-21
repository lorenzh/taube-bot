import type { ChatMessage, WaitingEntry } from '@taube-bot/chat/contracts';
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
