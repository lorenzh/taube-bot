import { describe, expect, it } from 'bun:test';
import {
  AgentIdParam,
  ChatPageQuery,
  ChatTool,
  RequestIdParam,
  SendMessageInput,
} from './chat-message';

describe('SendMessageInput', () => {
  it('§9.4: the default send mode is continue', () => {
    expect(SendMessageInput.parse({ content: 'Weiter?' })).toEqual({
      content: 'Weiter?',
      mode: 'continue',
    });
  });

  it('§9.4: refuses a message of only whitespace', () => {
    expect(SendMessageInput.safeParse({ content: ' \n\t ' }).success).toBe(false);
  });
});

describe('ChatTool', () => {
  it('§11.5: bounds title, kind and status, so a message event stays small', () => {
    expect(ChatTool.safeParse({ title: 't', kind: 'k'.repeat(65), status: 'done' }).success).toBe(
      false,
    );
    expect(ChatTool.safeParse({ title: 't', kind: 'edit', status: 's'.repeat(65) }).success).toBe(
      false,
    );
  });
});

describe('route parameters', () => {
  it('§10.4: accept slugs and request IDs and refuse anything else', () => {
    expect(AgentIdParam.safeParse('mira-2').success).toBe(true);
    expect(AgentIdParam.safeParse('Mira/..').success).toBe(false);
    expect(RequestIdParam.safeParse('3f1c2a9e-0000-4000-8000-000000000001').success).toBe(true);
    expect(RequestIdParam.safeParse('a b').success).toBe(false);
  });
});

describe('ChatPageQuery', () => {
  it('§11.1: pages hold 50 messages; a larger page is refused', () => {
    expect(ChatPageQuery.parse({})).toEqual({ limit: 50 });
    expect(ChatPageQuery.safeParse({ limit: '51' }).success).toBe(false);
  });
});

it('bounds request lookups and rejects malformed request tokens', () => {
  for (const requestId of ['a'.repeat(101), 'bad/token']) {
    expect(ChatPageQuery.safeParse({ requestId }).success).toBeFalse();
  }
});
