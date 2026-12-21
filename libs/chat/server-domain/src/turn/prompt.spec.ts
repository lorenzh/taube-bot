import { describe, expect, it } from 'bun:test';
import { MAIN_AGENT_HEADER } from '@taube-bot/agents/contracts';
import { composePrompt } from './prompt';

describe('composePrompt', () => {
  it('§9.4, §9.5: an orchestrator prompt starts with the header, then handover and message', () => {
    expect(
      composePrompt({ workingMode: 'orchestrator', handover: 'History', message: 'Go on' }),
    ).toBe(`${MAIN_AGENT_HEADER}\n\nHistory\n\nGo on`);
  });

  it('§9.4: working mode "selbst" sends no header, and a continued session no handover', () => {
    expect(composePrompt({ workingMode: 'self', message: 'Go on' })).toBe('Go on');
  });
});
