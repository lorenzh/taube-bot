import type { ChatContainer } from '@taube-bot/chat/contracts';
import { STOPPED } from '../testing';
import { statusOf } from './status-of';

const container = (changes: Partial<ChatContainer>): ChatContainer => ({ ...STOPPED, ...changes });

describe('statusOf', () => {
  it.each([
    [{ state: 'stopped' }, 'chat.status.stopped'],
    [{ state: 'starting', phase: 'creating' }, 'chat.status.starting'],
    [{ state: 'starting', phase: 'setup-global' }, 'chat.status.setup'],
    [{ state: 'starting', phase: 'setup-agent' }, 'chat.status.setup'],
    [{ state: 'ready' }, 'chat.status.ready'],
    [{ state: 'ready', subagents: 2 }, 'chat.status.subagents'],
    [{ state: 'working' }, 'chat.status.working'],
    [{ state: 'working', subagents: 2 }, 'chat.status.workingSubagents'],
    [{ state: 'error', cause: 'login-missing' }, 'chat.status.error'],
  ] satisfies [Partial<ChatContainer>, string][])('§11.1: %j reads %s', (changes, key) => {
    expect(statusOf(container(changes)).key).toBe(key);
  });

  it('§11.1: names the sub-agent count and the cause of an error', () => {
    const view = statusOf(container({ state: 'error', cause: 'setup-agent', subagents: 3 }));

    expect(view).toMatchObject({ count: 3, causeKey: 'chat.cause.setup-agent', tone: 'bad' });
  });
});
