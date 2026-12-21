import { describe, expect, it } from 'bun:test';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { chooseEviction } from './eviction';

const READY: ContainerStatus = { state: 'ready', startId: 1, subagents: [], vaultRuns: 0 };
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
        status: { state: 'working', startId: 2, subagents: [], vaultRuns: 0 } as const,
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
        status: { state: 'starting', phase: 'setup-agent', attempt: 0, startId: 3 } as const,
        lastActivityAt: at('10:01'),
      },
    ];

    expect(chooseEviction(candidates)).toBeUndefined();
  });

  it('§2.4: an agent restored without a last activity makes room only after all others', () => {
    const candidates = [
      { agentId: MIRA, status: READY, lastActivityAt: null },
      { agentId: OTTO, status: READY, lastActivityAt: at('10:05') },
    ];

    expect(chooseEviction(candidates)).toBe(OTTO);
    expect(chooseEviction(candidates.slice(0, 1))).toBe(MIRA);
  });
});
