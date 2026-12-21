import { Cron, CronPattern } from 'croner';
const MIN_GAP = 15;
const HOUR = 60;
const DAY = 24 * HOUR;

function selected(bits: number[]) {
  return bits.flatMap((bit, index) => (bit ? [index] : []));
}
function tooClose(minutes: number[], hours: number[]) {
  const times = hours.flatMap((hour) => minutes.map((minute) => hour * HOUR + minute));
  const start = times[0];
  if (start === undefined) return true;
  return times.some((value, i) => (times[i + 1] ?? start + DAY) - value < MIN_GAP);
}

/** Expand hour and minute fields so even ranges use fixed wall-clock DST semantics. */
export function schedule(text: string, timezone: string) {
  const fields = text.trim().split(/\s+/);
  if (fields.length !== 5 || text.length > 120 || text.includes('?')) return null;
  try {
    const pattern = new CronPattern(text, timezone, { mode: '5-part' });
    const minutes = selected(pattern.minute);
    const hours = selected(pattern.hour);
    if (tooClose(minutes, hours)) return null;
    const expanded = [minutes.join(','), hours.join(','), ...fields.slice(2)].join(' ');
    const job = new Cron(expanded, {
      mode: '5-part',
      paused: true,
      timezone,
      fixedTimeRule: 'no-wildcard',
    });
    return job.nextRun(new Date(0)) ? job : null;
  } catch {
    return null;
  }
}
