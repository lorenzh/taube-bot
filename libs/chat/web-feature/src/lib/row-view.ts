import { TAUBE_AGENT_ID, type Backend } from '@taube-bot/agents/contracts';
import type { AgentRow } from '@taube-bot/chat/web-data-access';
import type { AgentRowView } from '@taube-bot/chat/web-ui';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { formatDate, formatTime } from '@taube-bot/shared/util';

const BACKEND_NAMES: Record<Backend, string> = {
  claude: 'Claude',
  codex: 'Codex',
  grok: 'Grok',
};

/** Longest preview of the last message; the row cuts it to one line anyway. */
export const PREVIEW_MAX_CHARS = 200;

/** One line of text of a message, for the row of the list. */
function previewOf(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_MAX_CHARS);
}

/** The time for today's messages, the date for older ones (spec §11.1). */
function timeLabelOf(createdAt: string, format: FormatSettings, now: Date): string {
  const sameDay = formatDate(createdAt, format) === formatDate(now, format);
  return sameDay ? formatTime(createdAt, format) : formatDate(createdAt, format);
}

/** What the list component shows of an agent. */
export function rowViewOf(row: AgentRow, format: FormatSettings, now = new Date()): AgentRowView {
  const { agent, last, chat } = row;
  return {
    id: row.id,
    name: agent.name,
    taube: row.id === TAUBE_AGENT_ID,
    backend: BACKEND_NAMES[agent.backend],
    mode: agent.workingMode,
    container: chat?.container ?? null,
    lastText: last === null ? null : previewOf(last.text),
    timeLabel: last === null ? null : timeLabelOf(last.createdAt, format, now),
  };
}
