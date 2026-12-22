import { DEFAULT_FORMAT_PREFERENCES } from '@taube-bot/shared/contracts';
import { sessionGroups } from './session-groups';
import { message } from '../testing';

it('groups in display order by local calendar day across a month boundary', () => {
  const format = {
    ...DEFAULT_FORMAT_PREFERENCES,
    language: 'de' as const,
    displayTimeZone: 'device' as const,
    serverTimeZone: 'UTC',
  };
  const now = new Date(2026, 2, 1, 13);
  const items = [1, 1, 0, -1].map((day, index) => ({
    chatSessionId: index + 1,
    title: 'Example',
    updatedAt: message(1, { createdAt: new Date(2026, 2, day, 10).toISOString() }).createdAt,
    messageCount: 1,
    canResume: true,
  }));
  const groups = sessionGroups(items, format, now);
  expect(groups.map((group) => group.rows.length)).toEqual([2, 1, 1]);
  expect(groups.map((group) => group.relative)).toEqual(['today', 'yesterday', null]);
});
