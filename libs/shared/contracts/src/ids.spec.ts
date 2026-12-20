import { describe, expect, it } from 'bun:test';
import { AgentId } from './ids';
import { parseInput } from './parse';
import { SHARED_ERROR } from './error-codes.constants';

describe('§10.4: branded IDs at the boundary', () => {
  it('accepts an agent ID from a request', () => {
    expect(parseInput(AgentId, 'research')).toEqual({ ok: true, value: AgentId.parse('research') });
  });

  it('rejects an empty agent ID with the shared invalid-input code', () => {
    expect(parseInput(AgentId, '')).toEqual({ ok: false, code: SHARED_ERROR.invalidInput });
  });
});
