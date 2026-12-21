import { describe, expect, it } from 'bun:test';
import { HANDOVER } from '@taube-bot/chat/contracts';
import { buildHandover, type HandoverMessage } from './handover';

const user = (text: string): HandoverMessage => ({
  role: 'user',
  kind: 'message',
  text,
  tools: [],
});
const agent = (text: string, tools: HandoverMessage['tools'] = []): HandoverMessage => ({
  role: 'agent',
  kind: 'message',
  text,
  tools,
});

/** Messages oldest first, as the chat shows them; the handover takes them newest first. */
const newestFirst = (messages: HandoverMessage[]) => [...messages].reverse();

describe('buildHandover', () => {
  it('§9.4: an empty history gives no block', () => {
    expect(buildHandover([])).toBeUndefined();
  });

  it('§9.4: of 30 messages it takes the newest 10, oldest first, under the title', () => {
    const history = Array.from({ length: 30 }, (_, index) =>
      index % 2 === 0 ? user(`question ${index}`) : agent(`answer ${index}`),
    );

    const block = buildHandover(newestFirst(history));

    const expected = history
      .slice(20)
      .map(({ role, text }) => `${role === 'user' ? 'User' : 'Agent'}: ${text}`);
    expect(block).toBe([HANDOVER.title, ...expected].join('\n\n'));
  });

  it('§9.4: stops at a message boundary before 4,000 characters', () => {
    const long = 'x'.repeat(2500);
    const history = [user(`a${long}`), agent(`b${long}`), user(`c${long}`), agent('short')];

    const block = buildHandover(newestFirst(history)) ?? '';

    expect(block).toBe([HANDOVER.title, `User: c${long}`, 'Agent: short'].join('\n\n'));
    expect(block.length - HANDOVER.title.length - 2).toBeLessThanOrEqual(HANDOVER.maxChars);
  });

  it('§9.4: cuts the newest message at its end with "…" when it alone is too long', () => {
    const block = buildHandover(newestFirst([user('old'), agent('y'.repeat(5000))])) ?? '';

    const body = block.slice(HANDOVER.title.length + 2);
    expect(body).toHaveLength(HANDOVER.maxChars);
    expect(body.startsWith('Agent: yyy')).toBe(true);
    expect(body.endsWith('y…')).toBe(true);
  });

  it('§9.4: the cut never splits a character of two code units', () => {
    // "Agent: " is 7 units; the emoji starts right at the last unit before the ellipsis.
    const text = `${'y'.repeat(HANDOVER.maxChars - 7 - 2)}😀${'z'.repeat(100)}`;

    const body = (buildHandover([agent(text)]) ?? '').slice(HANDOVER.title.length + 2);

    expect(body.endsWith('y…')).toBe(true);
    expect(body).toHaveLength(HANDOVER.maxChars - 1);
  });

  it('§9.4: shows tool calls and routine results as one-liners and leaves out notices', () => {
    const history: HandoverMessage[] = [
      { role: 'user', kind: 'routine', text: 'Daily check prompt', tools: [] },
      { role: 'agent', kind: 'routine', text: 'All green.\nDetails follow.', tools: [] },
      { role: 'notice', kind: null, text: '', tools: [] },
      user('Fix the build'),
      agent('Fixed.', [{ title: 'Run tests', kind: 'execute', status: 'completed' }]),
    ];

    expect(buildHandover(newestFirst(history))).toBe(
      [
        HANDOVER.title,
        'Routine result: All green.',
        'User: Fix the build',
        'Tool: Run tests (completed)\nAgent: Fixed.',
      ].join('\n\n'),
    );
  });
});
