import { describe, expect, it } from 'bun:test';
import { CreateAgentInput, UpdateAgentInput } from './agent';
import { INSTRUCTION_MAX_BYTES } from './agents.constants';

const NEW_AGENT = { name: 'Mira', backend: 'codex' } as const;

describe('CreateAgentInput', () => {
  it('§9.1: a new agent works as orchestrator', () => {
    expect(CreateAgentInput.parse(NEW_AGENT).workingMode).toBe('orchestrator');
  });

  it.each([5, 120])('§2: accepts an idle time of %i min', (idleMinutes) => {
    expect(CreateAgentInput.safeParse({ ...NEW_AGENT, idleMinutes }).success).toBe(true);
  });

  it.each([4, 121])('§2: rejects an idle time of %i min', (idleMinutes) => {
    expect(CreateAgentInput.safeParse({ ...NEW_AGENT, idleMinutes }).success).toBe(false);
  });

  it('§9.3: rejects an instruction over 16 KB', () => {
    // Three bytes per character in UTF-8: the limit counts bytes, not characters.
    const instruction = '€'.repeat(Math.floor(INSTRUCTION_MAX_BYTES / 3) + 1);

    expect(CreateAgentInput.safeParse({ ...NEW_AGENT, instruction }).success).toBe(false);
  });

  it('§9.3: accepts an instruction of exactly 16 KB', () => {
    const instruction = 'a'.repeat(INSTRUCTION_MAX_BYTES);

    expect(CreateAgentInput.safeParse({ ...NEW_AGENT, instruction }).success).toBe(true);
  });

  it('rejects a setup script over 16 KB', () => {
    const setupScript = 'a'.repeat(INSTRUCTION_MAX_BYTES + 1);

    expect(CreateAgentInput.safeParse({ ...NEW_AGENT, setupScript }).success).toBe(false);
  });

  it('§9.1: the ID cannot be chosen', () => {
    expect(CreateAgentInput.safeParse({ ...NEW_AGENT, id: 'mira' }).success).toBe(false);
  });
});

describe('UpdateAgentInput', () => {
  it.each([4, 121])('§2: rejects an idle time of %i min', (idleMinutes) => {
    expect(UpdateAgentInput.safeParse({ idleMinutes }).success).toBe(false);
  });

  it('§9.1: null returns the idle time to the server default', () => {
    expect(UpdateAgentInput.parse({ idleMinutes: null })).toEqual({ idleMinutes: null });
  });
});
