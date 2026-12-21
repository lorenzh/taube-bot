import type { AgentRow } from '@taube-bot/chat/web-data-access';
import { DEFAULT_FORMAT_PREFERENCES, type FormatSettings } from '@taube-bot/shared/contracts';
import { agent, chatState, message } from '../testing';
import { PREVIEW_MAX_CHARS, rowViewOf } from './row-view';

const FORMAT: FormatSettings = {
  ...DEFAULT_FORMAT_PREFERENCES,
  language: 'de',
  displayTimeZone: 'Europe/Berlin',
  serverTimeZone: 'Europe/Berlin',
};
const NOW = new Date('2026-03-01T15:00:00.000Z');

const row = (changes: Partial<AgentRow> = {}): AgentRow => ({
  id: agent().id,
  agent: agent(),
  chat: chatState(),
  last: message(1, { text: 'Synthetic last words' }),
  ...changes,
});

describe('rowViewOf', () => {
  it('§11.1: shows the name, the backend, the working mode and the last message', () => {
    const view = rowViewOf(row(), FORMAT, NOW);

    expect(view).toMatchObject({
      name: 'Writer',
      backend: 'Claude',
      mode: 'orchestrator',
      lastText: 'Synthetic last words',
      taube: false,
    });
  });

  it('§9.1: marks the built-in agent Taube', () => {
    const taube = agent('taube', 'Taube');

    expect(rowViewOf(row({ id: taube.id, agent: taube }), FORMAT, NOW).taube).toBe(true);
  });

  it('§11.1: reads the time of a message from today and the date of an older one', () => {
    const today = rowViewOf(row(), FORMAT, NOW);
    const older = rowViewOf(
      row({ last: message(1, { createdAt: '2026-02-20T10:00:00.000Z' }) }),
      FORMAT,
      NOW,
    );

    expect(today.timeLabel).toBe('11:00');
    expect(older.timeLabel).toBe('20.02.2026');
  });

  it('§11.1: cuts a long last message to one short line', () => {
    const long = message(1, { text: `first\n\n  second ${'x'.repeat(PREVIEW_MAX_CHARS)}` });

    const view = rowViewOf(row({ last: long }), FORMAT, NOW);

    expect(view.lastText?.startsWith('first second ')).toBe(true);
    expect(view.lastText).toHaveLength(PREVIEW_MAX_CHARS);
  });

  it('§11.1: has no last message and no state for an agent that is new or unreadable', () => {
    const view = rowViewOf(row({ last: null, chat: null }), FORMAT, NOW);

    expect(view).toMatchObject({ lastText: null, timeLabel: null, container: null });
  });
});
