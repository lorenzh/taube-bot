import { describe, expect, it } from 'bun:test';
import { createManualClock } from './manual-clock';

const START = new Date('2026-03-01T10:00:00.000Z');

describe('createManualClock', () => {
  it('§13: starts at the given time and moves only on advance', () => {
    const clock = createManualClock(START);

    clock.advance(90_000);

    expect(clock.now().toISOString()).toBe('2026-03-01T10:01:30.000Z');
  });

  it('§13: fires due timers in the order of their due time', () => {
    const clock = createManualClock(START);
    const fired: string[] = [];
    clock.setTimer(() => fired.push('late'), 300);
    clock.setTimer(() => fired.push('early'), 100);
    clock.setTimer(() => fired.push('same-time-second'), 100);
    clock.setTimer(() => fired.push('not-due'), 1000);

    clock.advance(500);

    expect(fired).toEqual(['early', 'same-time-second', 'late']);
  });

  it('§13: shows the due time inside a timer callback', () => {
    const clock = createManualClock(START);
    const seen: string[] = [];
    clock.setTimer(() => seen.push(clock.now().toISOString()), 200);

    clock.advance(1000);

    expect(seen).toEqual(['2026-03-01T10:00:00.200Z']);
    expect(clock.now().toISOString()).toBe('2026-03-01T10:00:01.000Z');
  });

  it('§13: fires a timer that a callback sets inside the advanced span', () => {
    const clock = createManualClock(START);
    const fired: string[] = [];
    clock.setTimer(() => {
      fired.push('first');
      clock.setTimer(() => fired.push('second'), 100);
    }, 100);

    clock.advance(250);

    expect(fired).toEqual(['first', 'second']);
  });

  it('§13: does not fire a cancelled timer', () => {
    const clock = createManualClock(START);
    const fired: string[] = [];
    const timer = clock.setTimer(() => fired.push('cancelled'), 100);

    timer.cancel();
    clock.advance(500);

    expect(fired).toEqual([]);
  });

  it('§13: fires a timer with a negative delay at the current time, like setTimeout', () => {
    const clock = createManualClock(START);
    const seen: string[] = [];
    clock.setTimer(() => seen.push(clock.now().toISOString()), -500);

    clock.advance(100);

    expect(seen).toEqual(['2026-03-01T10:00:00.000Z']);
    expect(clock.now().toISOString()).toBe('2026-03-01T10:00:00.100Z');
  });

  it('§13: refuses to advance by a negative amount', () => {
    const clock = createManualClock(START);

    expect(() => clock.advance(-1)).toThrow(RangeError);
  });
});
