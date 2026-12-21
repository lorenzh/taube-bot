import { it, expect } from 'bun:test';
import { schedule } from './schedule';

const zone = 'Europe/Berlin';
const at = (s: string) => new Date(s + 'Z');
it('§7: enforces the minimum spacing including across the hour', () => {
  for (const bad of ['*/5 * * * *', '59,1 * * * *', 'bad', '* * * * * *', '0 0 31 2 *']) {
    expect(schedule(bad, zone)).toBeNull();
  }
  expect(schedule('*/15 * * * *', zone)).not.toBeNull();
  expect(schedule('0,55 2 * * *', zone)).not.toBeNull();
});
it('§7: nonexistent local time runs at the first valid minute and repeated time runs once', () => {
  const job = schedule('30 2 * * *', zone);
  expect(job?.nextRun(at('2026-03-29T00:00'))).toEqual(at('2026-03-29T01:00'));
  expect(job?.nextRuns(2, at('2026-10-24T23:00'))).toEqual([
    at('2026-10-25T00:30'),
    at('2026-10-26T01:30'),
  ]);
});
