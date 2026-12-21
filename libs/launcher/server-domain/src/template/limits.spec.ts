import { describe, expect, it } from 'bun:test';
import { clampLimits } from './limits';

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
