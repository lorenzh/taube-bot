import { describe, expect, it } from 'bun:test';
import { RUNTIME_ERROR } from './error-codes.constants';
import { agentBudgetMib, checkMemoryBudget, largestMemoryPerContainerMib } from './memory-budget';

// Synthetic `MemTotal` of a host with 8 GB RAM: Docker reports a little less than 8 GiB.
const HOST_8GB_BYTES = 8_245_673_984;
const HOST_4GB_BYTES = 3_978_027_008;
const HOST_16GB_BYTES = 16_630_091_776;

describe('agentBudgetMib', () => {
  it('§8.4: an 8 GB host has 6 GiB for agents (MemTotal rounded up to 8 GiB, minus 2 GiB)', () => {
    expect(agentBudgetMib(HOST_8GB_BYTES)).toBe(6144);
  });
});

describe('checkMemoryBudget', () => {
  it('§8.4: 2 containers of 3 GiB fit an 8 GB host', () => {
    const result = checkMemoryBudget(
      { maxRunning: 2, memoryPerContainerMib: 3072 },
      HOST_8GB_BYTES,
    );

    expect(result).toEqual({ ok: true, value: { budgetMib: 6144 } });
  });

  it('§8.4: 2 containers of 3.5 GiB do not fit an 8 GB host', () => {
    const result = checkMemoryBudget(
      { maxRunning: 2, memoryPerContainerMib: 3584 },
      HOST_8GB_BYTES,
    );

    expect(result).toEqual({ ok: false, code: RUNTIME_ERROR.memoryOverBudget });
  });

  it('§8.4: 1 container of 3.5 GiB fits an 8 GB host', () => {
    const result = checkMemoryBudget(
      { maxRunning: 1, memoryPerContainerMib: 3584 },
      HOST_8GB_BYTES,
    );

    expect(result.ok).toBe(true);
  });

  it('§8.4: 3 containers of 3 GiB do not fit an 8 GB host', () => {
    const result = checkMemoryBudget(
      { maxRunning: 3, memoryPerContainerMib: 3072 },
      HOST_8GB_BYTES,
    );

    expect(result.ok).toBe(false);
  });
});

describe('largestMemoryPerContainerMib', () => {
  it('§8.4: shows 3 GiB as the largest value for 2 containers on an 8 GB host', () => {
    expect(largestMemoryPerContainerMib(2, HOST_8GB_BYTES)).toEqual({ ok: true, value: 3072 });
  });

  it('§8.4: shows 6 GiB as the largest value for 1 container on an 8 GB host', () => {
    expect(largestMemoryPerContainerMib(1, HOST_8GB_BYTES)).toEqual({ ok: true, value: 6144 });
  });

  it('§8.4: rounds down to a 0.5 GiB step', () => {
    // A 16 GB host has a budget of 14 GiB; 14 GiB / 3 is about 4.67 GiB.
    expect(largestMemoryPerContainerMib(3, HOST_16GB_BYTES)).toEqual({ ok: true, value: 4608 });
  });

  it('§8.4: has no value when even 1.5 GiB per container does not fit', () => {
    expect(largestMemoryPerContainerMib(2, HOST_4GB_BYTES)).toEqual({ ok: true, value: null });
  });

  it.each([0, -1, 1.5, Number.NaN])(
    '§8.4: rejects maxRunning %p from a settings form that is being edited',
    (maxRunning) => {
      expect(largestMemoryPerContainerMib(maxRunning, HOST_8GB_BYTES)).toEqual({
        ok: false,
        code: RUNTIME_ERROR.invalidMemoryInput,
      });
    },
  );
});
