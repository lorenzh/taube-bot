import { describe, expect, it } from 'bun:test';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { chooseEviction } from './eviction';

const READY: ContainerStatus = { state: 'ready', subagents: [], vaultRuns: 0 };
const MIRA = AgentId.parse('mira');
const OTTO = AgentId.parse('otto');
const at = (time: string) => new Date(`2026-03-01T${time}:00.000Z`);

describe('chooseEviction', () => {
  it('§8.4: picks the ready agent that has been idle longest', () => {
    const candidates = [
      { agentId: MIRA, status: READY, lastActivityAt: at('10:05') },
      { agentId: OTTO, status: READY, lastActivityAt: at('10:01') },
    ];

    expect(chooseEviction(candidates)).toBe(OTTO);
  });

  it('§8.4: never picks an agent whose turn runs', () => {
    const candidates = [
      { agentId: MIRA, status: READY, lastActivityAt: at('10:05') },
      {
        agentId: OTTO,
        status: { state: 'working', subagents: [], vaultRuns: 0 } as const,
        lastActivityAt: at('10:01'),
      },
    ];

    expect(chooseEviction(candidates)).toBe(MIRA);
  });

  it('§8.4: never picks a ready agent with a running sub-agent or vault run', () => {
    const candidates = [
      {
        agentId: MIRA,
        status: { ...READY, subagents: [TaubeSessionId.parse('sub-a')] },
        lastActivityAt: at('10:01'),
      },
      { agentId: OTTO, status: { ...READY, vaultRuns: 1 }, lastActivityAt: at('10:02') },
    ];

    expect(chooseEviction(candidates)).toBeUndefined();
  });

  it('§8.4: never picks a container that is still starting', () => {
    const candidates = [
      {
        agentId: MIRA,
        status: { state: 'starting', phase: 'setup-agent', attempt: 0 } as const,
        lastActivityAt: at('10:01'),
      },
    ];

    expect(chooseEviction(candidates)).toBeUndefined();
  });
});
