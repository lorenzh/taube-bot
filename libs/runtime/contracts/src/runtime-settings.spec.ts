import { describe, expect, it } from 'bun:test';
import { RuntimeSettings } from './runtime-settings';

describe('RuntimeSettings', () => {
  it('§2.1, §8.4: defaults to 20 min idle time, 2 containers of 3 GiB', () => {
    expect(RuntimeSettings.parse({})).toEqual({
      idleMinutes: 20,
      maxRunning: 2,
      memoryPerContainerMib: 3072,
    });
  });

  it.each([5, 120])('§2: accepts a global idle time of %i min', (idleMinutes) => {
    expect(RuntimeSettings.safeParse({ idleMinutes }).success).toBe(true);
  });

  it.each([4, 121])('§2: rejects a global idle time of %i min', (idleMinutes) => {
    expect(RuntimeSettings.safeParse({ idleMinutes }).success).toBe(false);
  });

  it('§8.4: accepts 1.5 GiB per container, the lower limit', () => {
    expect(RuntimeSettings.safeParse({ memoryPerContainerMib: 1536 }).success).toBe(true);
  });

  it('§8.4: rejects 1 GiB per container, below the lower limit', () => {
    expect(RuntimeSettings.safeParse({ memoryPerContainerMib: 1024 }).success).toBe(false);
  });

  it('§8.4: rejects memory that is not a 0.5 GiB step', () => {
    expect(RuntimeSettings.safeParse({ memoryPerContainerMib: 2000 }).success).toBe(false);
  });

  it('§8.4: rejects maxRunning 0', () => {
    expect(RuntimeSettings.safeParse({ maxRunning: 0 }).success).toBe(false);
  });
});
