import { describe, expect, it } from 'bun:test';
import type { ChatMessageRow } from '@taube-bot/chat/server-data';
import { createLogger, createManualClock } from '@taube-bot/platform/server-kit';
import { AgentId, err, ok, RequestId } from '@taube-bot/shared/contracts';
import type { ChatDependencies, ChatPublish } from '../chat-dependencies';
import { checkedPublish } from '../checked-publish';
import { publishMessage } from './messages';

const ROW: ChatMessageRow = {
  id: 1,
  agentId: AgentId.parse('research'),
  chatSessionId: 1,
  role: 'agent',
  kind: 'message',
  requestId: RequestId.parse('req-1'),
  text: 'Done.',
  status: 'complete',
  abortReason: null,
  errorCode: null,
  tools: [],
  omittedTools: 0,
  taubeSessionId: null,
  turnNumber: 1,
  createdAt: '2026-12-21T09:00:00.000Z',
};

function publishing() {
  const sent: { type: string; payload: unknown }[] = [];
  const publish = ((type, payload) => {
    sent.push({ type, payload });
    return ok(sent.length);
  }) as ChatPublish;
  return { sent, deps: { publish } as ChatDependencies };
}

describe('publishMessage', () => {
  it('§11.5: sends a small message whole', () => {
    const { sent, deps } = publishing();

    publishMessage(deps, ROW);

    expect(sent[0]?.payload).toMatchObject({ textOmitted: false, toolsOmitted: false });
  });

  it('§11.5: leaves out the tool calls when escaped titles would pass the 64 KiB of an event', () => {
    const { sent, deps } = publishing();
    // A control character is escaped as \u0001: six bytes in the event for one stored unit.
    const tool = { title: '\u0001'.repeat(200), kind: 'read', status: 'completed' };

    publishMessage(deps, { ...ROW, tools: Array.from({ length: 100 }, () => tool) });

    expect(sent[0]?.payload).toMatchObject({
      message: { tools: [], text: 'Done.' },
      textOmitted: false,
      toolsOmitted: true,
    });
  });
});

describe('checkedPublish', () => {
  it('§11.5: logs an event the hub dropped instead of losing it silently', () => {
    const lines: string[] = [];
    const clock = createManualClock(new Date('2026-12-21T09:00:00.000Z'));
    const logger = createLogger({ level: 'warn', clock, write: (line) => lines.push(line) });
    const refusing = (() => err('realtime.event-too-large')) as ChatPublish;

    const result = checkedPublish(refusing, logger)('chat.turn', {
      agentId: AgentId.parse('research'),
      requestId: RequestId.parse('req-1'),
      chatSessionId: 1,
      state: 'ended',
    });

    expect(result.ok).toBe(false);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      msg: 'a chat event was dropped',
      type: 'chat.turn',
      code: 'realtime.event-too-large',
    });
  });
});
