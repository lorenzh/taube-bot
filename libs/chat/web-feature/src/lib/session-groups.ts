import type { ChatSessionSummary } from '@taube-bot/chat/contracts';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { formatDate, formatNumber, formatTime } from '@taube-bot/shared/util';

function sessionRow(session: ChatSessionSummary, format: FormatSettings) {
  return {
    ...session,
    time: formatTime(session.updatedAt, format),
    count: formatNumber(session.messageCount, format),
  };
}

export interface Group {
  date: string;
  relative: 'today' | 'yesterday' | null;
  rows: ReturnType<typeof sessionRow>[];
}

export function sessionGroups(
  sessions: readonly ChatSessionSummary[],
  format: FormatSettings,
  now: Date,
) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const labels = new Map([
    [formatDate(now, format), 'today'],
    [formatDate(yesterday, format), 'yesterday'],
  ] as const);
  const groups = new Map<string, Group>();
  for (const session of sessions) {
    const date = formatDate(session.updatedAt, format);
    const group: Group = groups.get(date) ?? { date, relative: labels.get(date) ?? null, rows: [] };
    group.rows.push(sessionRow(session, format));
    groups.set(date, group);
  }
  return [...groups.values()];
}
