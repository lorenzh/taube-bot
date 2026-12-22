import { describe, expect, it } from 'bun:test';
import type { ToolEvent, TurnDelta } from '@losoft/taube/contract';
import {
  CHAT_TEXT_MAX_CHARS,
  CHAT_TOOL_FIELD_MAX_CHARS,
  CHAT_TOOL_TITLE_MAX_CHARS,
  CHAT_TOOLS_MAX,
} from '@taube-bot/chat/contracts';
import { applyDelta, emptyAnswer, toolsOf } from './answer-state';

const tool = (index: number): ToolEvent => ({
  type: 'tool',
  toolCallId: `call-${index}`,
  title: `Read file ${index}`,
  startedAt: '2026-12-21T09:00:00.000Z',
  kind: 'read',
  status: 'completed',
  finishedAt: null,
});

const turnLine = (number: number): TurnDelta => ({
  type: 'turn',
  seq: 1,
  turn: { number, startedAt: '2026-12-21T09:00:00.000Z', prompt: 'Go', status: 'running' },
});

describe('answer state', () => {
  it('§9.4: keeps the newest turn of the run and starts over with a newer one', () => {
    const state = emptyAnswer();
    applyDelta(state, turnLine(1));
    applyDelta(state, { type: 'text', seq: 2, turn: 1, index: 0, responseAppend: 'old' });

    expect(applyDelta(state, turnLine(2))).toEqual({ type: 'reset', text: '' });
    applyDelta(state, { type: 'text', seq: 4, turn: 1, index: 0, responseAppend: 'late' });
    applyDelta(state, { type: 'text', seq: 5, turn: 2, index: 0, responseAppend: 'new' });

    expect(state).toMatchObject({ turn: 2, text: 'new' });
  });

  it('§9.4: stores at most 100 tool calls and counts the rest', () => {
    const state = emptyAnswer();
    applyDelta(state, turnLine(1));
    for (let index = 0; index < CHAT_TOOLS_MAX + 3; index += 1) {
      applyDelta(state, { type: 'event', seq: index + 2, turn: 1, index, event: tool(index) });
    }

    const { tools, omittedTools } = toolsOf(state);
    expect(tools).toHaveLength(CHAT_TOOLS_MAX);
    expect(tools[0]).toEqual({ title: 'Read file 0', kind: 'read', status: 'completed' });
    expect(omittedTools).toBe(3);
  });

  it('§11.5: cuts long tool titles, kinds and statuses at whole characters', () => {
    const state = emptyAnswer();
    applyDelta(state, turnLine(1));
    const long = `${'a'.repeat(CHAT_TOOL_TITLE_MAX_CHARS - 2)}😀😀`;
    const event = { ...tool(0), title: long, kind: 'k'.repeat(100) } as ToolEvent;
    applyDelta(state, { type: 'event', seq: 2, turn: 1, index: 0, event });

    const [stored] = toolsOf(state).tools;
    expect(stored?.title).toBe(`${'a'.repeat(CHAT_TOOL_TITLE_MAX_CHARS - 2)}…`);
    expect(stored?.kind).toHaveLength(CHAT_TOOL_FIELD_MAX_CHARS);
  });

  it('§9.4: drops an answer that grows past the limit instead of cutting it', () => {
    const state = emptyAnswer();
    applyDelta(state, turnLine(1));
    applyDelta(state, {
      type: 'text',
      seq: 2,
      turn: 1,
      index: 0,
      responseAppend: 'x'.repeat(CHAT_TEXT_MAX_CHARS),
    });

    const change = applyDelta(state, {
      type: 'text',
      seq: 3,
      turn: 1,
      index: 0,
      responseAppend: 'y',
    });

    expect(change).toEqual({ type: 'reset', text: '' });
    expect(state).toMatchObject({ text: '', tooLarge: true });
  });
});

it('rebuilds recent activity on reconnect without carrying over the previous run', () => {
  const state = emptyAnswer();
  const turn = {
    startedAt: '2026-12-21T09:00:00.000Z',
    firstOutputAt: null,
    finishedAt: null,
    stopReason: null,
    prompt: 'Check',
    number: 1,
    response: '',
    omittedEvents: 0,
    events: [{ ...tool(1), title: 'Read private-file' }],
  };
  const snapshot = (status: 'running' | 'completed'): TurnDelta => ({
    type: 'snapshot',
    seq: 0,
    available: true,
    sessionId: 'run-1',
    turns: [{ ...turn, status }],
  });
  applyDelta(state, snapshot('running'));
  expect(state.recent).toMatchObject([{ title: 'read', index: 0 }]);
  applyDelta(state, snapshot('completed'));
  expect(state.recent).toEqual([]);
  applyDelta(state, turnLine(2));
  expect(state.recent).toEqual([]);
});
