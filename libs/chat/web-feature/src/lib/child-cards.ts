import type { ChatMessage, Subagent } from '@taube-bot/chat/contracts';

/** An answer is recorded at turn end. A continued session shares one Taube ID. */
export function cardsByMessage(messages: readonly ChatMessage[], rows: Subagent[]) {
  const answers = messages.filter((message) => message.role === 'agent');
  const cards = new Map<number, Subagent[]>();
  for (const child of rows) {
    if (child.grandchild || !child.parentId) continue;
    const answer = answers.find(
      (message) =>
        message.taubeSessionId === child.parentId &&
        Date.parse(message.createdAt) >= Date.parse(child.startedAt),
    );
    if (!answer) continue;
    const nested = rows.filter((row) => row.grandchild && row.parentId === child.id);
    cards.set(answer.id, [...(cards.get(answer.id) ?? []), child, ...nested]);
  }
  return cards;
}
