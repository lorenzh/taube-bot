import { describe, expect, it } from 'bun:test';
import { ChatPageQuery, SendMessageInput } from './chat-message';

describe('SendMessageInput', () => {
  it('§9.4: after a pause "Fortsetzen" is preselected, so a message without a mode continues', () => {
    expect(SendMessageInput.parse({ content: 'Weiter?' })).toEqual({
      content: 'Weiter?',
      mode: 'continue',
    });
  });
});

describe('ChatPageQuery', () => {
  it('§11.1: pages hold 50 messages; a larger page is refused', () => {
    expect(ChatPageQuery.parse({})).toEqual({ limit: 50 });
    expect(ChatPageQuery.safeParse({ limit: '51' }).success).toBe(false);
  });
});
