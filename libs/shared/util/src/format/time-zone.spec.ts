import { describe, expect, it } from 'bun:test';
import { TimeZone } from '@taube-bot/shared/contracts';
import { listTimeZones } from './time-zone';

describe('listTimeZones', () => {
  it('§11.3, E74: offers real IANA zones, UTC and Europe/Berlin among them', () => {
    const zones = listTimeZones();

    expect(zones).toContain('UTC');
    expect(zones).toContain('Europe/Berlin');
    expect(zones.every((zone) => TimeZone.safeParse(zone).success)).toBe(true);
    expect(new Set(zones).size).toBe(zones.length);
  });
});
