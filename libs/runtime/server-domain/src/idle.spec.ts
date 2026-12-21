import { describe, expect, it } from 'bun:test';
import { isIdleFor, resolveIdleMinutes } from './idle';

const LAST_ACTIVITY = new Date('2026-03-01T10:00:00.000Z');
const minutesLater = (minutes: number) => new Date(LAST_ACTIVITY.getTime() + minutes * 60_000);

describe('resolveIdleMinutes', () => {
  it('§2.1: the agent override wins over the global setting', () => {
    expect(resolveIdleMinutes(120, 20)).toBe(120);
  });

  it('§2.1: without an override the global setting applies', () => {
    expect(resolveIdleMinutes(null, 45)).toBe(45);
  });
});

describe('isIdleFor', () => {
  it('§2.1: is not idle 1 ms before the idle time', () => {
    const now = new Date(minutesLater(20).getTime() - 1);

    expect(isIdleFor(LAST_ACTIVITY, now, 20)).toBe(false);
  });

  it('§2.1: is idle exactly at the idle time', () => {
    expect(isIdleFor(LAST_ACTIVITY, minutesLater(20), 20)).toBe(true);
  });
});
