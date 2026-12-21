import { describe, expect, it } from 'bun:test';
import { agentBudget, clampLimits } from './limits';

const GIB = 1024 * 1024 * 1024;
const HOST = { memTotalBytes: 8 * GIB, cpus: 4 };

describe('clampLimits', () => {
  it('§8.4: clamps limits to the upper bounds', () => {
    expect(clampLimits('agent', { memoryBytes: 7 * GIB, cpus: 8 }, HOST)).toEqual({
      memoryBytes: 6 * GIB,
      cpus: 4,
    });
    expect(clampLimits('login-codex', { memoryBytes: 3 * GIB, cpus: 2 }, HOST)).toEqual({
      memoryBytes: 1 * GIB,
      cpus: 2,
    });
  });

  it('§8.4: keeps limits within the bounds as they are', () => {
    expect(clampLimits('taube', { memoryBytes: 3 * GIB, cpus: 2 }, HOST)).toEqual({
      memoryBytes: 3 * GIB,
      cpus: 2,
    });
  });
});

describe('agentBudget', () => {
  it('§8.4: counts the MemTotal of an 8 GB host (7.6 GiB) as 8 GiB, so the budget is 6 GiB', () => {
    expect(agentBudget(7.6 * GIB)).toBe(6 * GIB);
  });
});
