import { HANDOVER, type ChatMessage } from '@taube-bot/chat/contracts';
import { cutWithEllipsis } from './cut-text';

export type HandoverMessage = Pick<ChatMessage, 'role' | 'kind' | 'text' | 'tools'>;

const SEPARATOR = '\n\n';

const firstLine = (text: string) => text.split('\n', 1)[0] ?? '';

/** Agent text with its tool calls as one-liners before it (spec §9.4). */
function agentEntry({ kind, text, tools }: HandoverMessage): string | undefined {
  if (kind === 'routine') return `Routine result: ${firstLine(text)}`;
  const lines = tools.map(({ title, status }) => `Tool: ${title} (${status})`);
  if (text !== '') lines.push(`Agent: ${text}`);
  return lines.length === 0 ? undefined : lines.join('\n');
}

/**
 * One entry of the block, or `undefined` for what it leaves out: notices, and prompts the
 * user did not write (routine prompts, sub-agent reports).
 */
function entryOf(message: HandoverMessage): string | undefined {
  switch (message.role) {
    case 'user':
      return message.kind === 'message' ? `User: ${message.text}` : undefined;
    case 'agent':
      return agentEntry(message);
    case 'notice':
      return undefined;
  }
}

const cut = (entry: string) => cutWithEllipsis(entry, HANDOVER.maxChars, HANDOVER.ellipsis);

/** Entries from the newest backwards: at most 10 and 4,000 characters, whole messages only. */
function newestEntries(messages: readonly HandoverMessage[]): string[] {
  const taken: string[] = [];
  let length = 0;
  for (const message of messages) {
    const entry = entryOf(message);
    if (entry === undefined) continue;
    const next = length + (taken.length === 0 ? 0 : SEPARATOR.length) + entry.length;
    if (next > HANDOVER.maxChars) return taken.length === 0 ? [cut(entry)] : taken;
    taken.push(entry);
    length = next;
    if (taken.length === HANDOVER.maxMessages) return taken;
  }
  return taken;
}

/**
 * The block "Previous conversation" for the first prompt of a new session (spec §9.4), from
 * the history newest first; `undefined` when nothing goes into it.
 */
export function buildHandover(newestFirst: readonly HandoverMessage[]): string | undefined {
  const entries = newestEntries(newestFirst);
  if (entries.length === 0) return undefined;
  return [HANDOVER.title, ...entries.reverse()].join(SEPARATOR);
}
