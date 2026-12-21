import { describe, expect, it } from 'bun:test';
import { AGENT_API_LIMITS } from './agent-api.constants';
import { errorBodyOf } from './error-body';
import { AGENT_API_ERROR } from './error-codes.constants';
import { ChatHistoryQuery, NotifyInput } from './requests';

describe('NotifyInput', () => {
  it('§4.2: takes a text up to the cap and trims it', () => {
    const atCap = 'x'.repeat(AGENT_API_LIMITS.notifyTextChars);

    expect(NotifyInput.safeParse({ text: ` ${atCap} ` }).data).toEqual({ text: atCap });
    expect(NotifyInput.safeParse({ text: `${atCap}x` }).success).toBe(false);
  });

  it('§10.4: refuses a blank text and fields it does not know', () => {
    expect(NotifyInput.safeParse({ text: '  ' }).success).toBe(false);
    expect(NotifyInput.safeParse({ text: 'Hi', title: 'Hi' }).success).toBe(false);
  });
});

describe('ChatHistoryQuery', () => {
  it('§4.2: defaults to 10 messages and takes at most 20', () => {
    expect(ChatHistoryQuery.parse({})).toEqual({ limit: AGENT_API_LIMITS.historyDefaultLimit });
    expect(ChatHistoryQuery.safeParse({ limit: '20' }).success).toBe(true);
    expect(ChatHistoryQuery.safeParse({ limit: '21' }).success).toBe(false);
    expect(ChatHistoryQuery.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('§10.4: refuses an unknown parameter and an ID that is not a whole number', () => {
    expect(ChatHistoryQuery.safeParse({ agent: 'research' }).success).toBe(false);
    expect(ChatHistoryQuery.safeParse({ before: '1.5' }).success).toBe(false);
  });
});

describe('errorBodyOf', () => {
  it('§4.1: gives the message and the code of the error shape', () => {
    expect(errorBodyOf(AGENT_API_ERROR.forbidden)).toEqual({
      error: 'not allowed: only the agent Taube may do this',
      code: 'agent-api.forbidden',
    });
  });

  it('§4.1: a code it does not know keeps the code with a general message', () => {
    expect(errorBodyOf('chat.agent-deleting')).toEqual({
      error: 'The request failed.',
      code: 'chat.agent-deleting',
    });
  });
});
