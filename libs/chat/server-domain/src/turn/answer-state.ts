import { toolLabel } from './tool-label';
import type { ToolEvent, Turn, TurnDelta, TurnEvent } from '@losoft/taube/contract';
import {
  CHAT_TEXT_MAX_CHARS,
  CHAT_TOOL_FIELD_MAX_CHARS,
  CHAT_TOOL_TITLE_MAX_CHARS,
  CHAT_TOOLS_MAX,
  HANDOVER,
  LIVE_TOOLS_MAX,
  type LiveActivity,
  type ChatTool,
} from '@taube-bot/chat/contracts';
import { cutAtCodePoint, cutWithEllipsis } from './cut-text';

/**
 * The answer of a run as far as its delta lines have shown it. Only the newest turn of the
 * run counts: a follow-up run may list turns of the conversation before it.
 */
export interface AnswerState {
  turn: number | undefined;
  text: string;
  /** The text grew past `CHAT_TEXT_MAX_CHARS`; it is dropped, not cut. */
  tooLarge: boolean;
  readonly tools: Map<number, ChatTool>;
  readonly recent: LiveActivity['tools'];
}

/** What a delta line changes, for the live text in the app. */
export type AnswerChange =
  | { readonly type: 'reset'; readonly text: string }
  | { readonly type: 'append'; readonly text: string };

export const emptyAnswer = (): AnswerState => ({
  turn: undefined,
  text: '',
  tooLarge: false,
  tools: new Map(),
  recent: [],
});

const isTool = (event: TurnEvent): event is ToolEvent => event.type === 'tool';

function recordTool(state: AnswerState, index: number, event: ToolEvent) {
  const { kind, status, startedAt, finishedAt } = event;
  const label = toolLabel(event);
  state.tools.set(index, { title: title(label), kind: field(kind), status: field(status) });
  const existing = state.recent.findIndex((tool) => tool.index === index);
  if (existing !== -1) state.recent.splice(existing, 1);
  state.recent.push({
    index,
    title: kind === 'execute' ? label : kind,
    kind,
    status,
    startedAt,
    finishedAt,
  });
  if (state.recent.length > LIVE_TOOLS_MAX) state.recent.shift();
}

function startTurn(state: AnswerState, turn: number, text: string, events: readonly TurnEvent[]) {
  state.turn = turn;
  state.tools.clear();
  state.recent.length = 0;
  events.forEach((event, index) => {
    if (isTool(event)) recordTool(state, index, event);
  });
  setText(state, text);
}

function setText(state: AnswerState, text: string) {
  state.tooLarge = text.length > CHAT_TEXT_MAX_CHARS;
  state.text = state.tooLarge ? '' : text;
}

function fromSnapshot(state: AnswerState, turns: readonly Turn[]): AnswerChange | undefined {
  const last = turns.at(-1);
  state.recent.length = 0;
  if (last === undefined) return undefined;
  startTurn(state, last.number, last.response, last.events ?? []);
  if (last.status !== 'running') state.recent.length = 0;
  return { type: 'reset', text: state.text };
}

function append(state: AnswerState, turn: number, text: string): AnswerChange | undefined {
  if (turn !== state.turn || state.tooLarge) return undefined;
  setText(state, state.text + text);
  return state.tooLarge ? { type: 'reset', text: '' } : { type: 'append', text };
}

/** Applies one delta line (see the table of delta types in Taube's CLI guide). */
export function applyDelta(state: AnswerState, delta: TurnDelta): AnswerChange | undefined {
  switch (delta.type) {
    case 'snapshot':
      return fromSnapshot(state, delta.turns);
    case 'turn':
      if (state.turn !== undefined && delta.turn.number <= state.turn) return undefined;
      startTurn(state, delta.turn.number, '', []);
      return { type: 'reset', text: '' };
    case 'text':
      return append(state, delta.turn, delta.responseAppend);
    case 'event':
      if (delta.turn === state.turn && isTool(delta.event))
        recordTool(state, delta.index, delta.event);
      return undefined;
    default:
      return undefined;
  }
}

const title = (text: string) => cutWithEllipsis(text, CHAT_TOOL_TITLE_MAX_CHARS, HANDOVER.ellipsis);
const field = (text: string) => cutAtCodePoint(text, CHAT_TOOL_FIELD_MAX_CHARS);

/** The tool calls as stored one-liners: the first `CHAT_TOOLS_MAX`, the rest only counted. */
export function toolsOf(state: AnswerState): { tools: ChatTool[]; omittedTools: number } {
  const all = [...state.tools.entries()].sort(([a], [b]) => a - b).map(([, event]) => event);
  const tools = all.slice(0, CHAT_TOOLS_MAX);
  return { tools, omittedTools: all.length - tools.length };
}
