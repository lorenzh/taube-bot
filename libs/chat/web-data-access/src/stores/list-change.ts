import type { Agent } from '@taube-bot/agents/contracts';
import type { ChatStreamItem } from '../realtime/chat-realtime';
import type { AgentRow } from './agent-row';

/** What a realtime item means for the list: nothing, new rows, or a change of one row. */
export type ListChange =
  | { readonly kind: 'none' }
  | { readonly kind: 'reload' }
  | { readonly kind: 'row'; readonly id: Agent['id']; readonly changes: Partial<AgentRow> };

const NONE: ListChange = { kind: 'none' };

/** Maps an item of the stream to the change of the list; the container and the last message follow it. */
export function listChange(
  rows: Readonly<Record<string, AgentRow | undefined>>,
  item: ChatStreamItem,
): ListChange {
  if (item.kind === 'resync') return { kind: 'reload' };
  const { type, payload } = item.event;
  if (type === 'chat.container') {
    const row = rows[payload.agentId];
    if (!row?.chat) return NONE;
    return {
      kind: 'row',
      id: row.id,
      changes: { chat: { ...row.chat, container: payload.container } },
    };
  }
  if (type !== 'chat.message') return NONE;
  const row = rows[payload.message.agentId];
  if (row === undefined) return { kind: 'reload' };
  const isNewer = row.last === null || row.last.id <= payload.message.id;
  return isNewer ? { kind: 'row', id: row.id, changes: { last: payload.message } } : NONE;
}
