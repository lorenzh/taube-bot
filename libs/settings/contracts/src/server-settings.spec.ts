import { describe, expect, it } from 'bun:test';
import { ServerSettingsChange } from './server-settings';
import { suggestedTaubeSessions } from './suggested-sessions';

describe('ServerSettingsChange', () => {
  it.each([5, 20, 120])('E76: accepts an idle time of %i minutes', (idleMinutes) => {
    expect(ServerSettingsChange.safeParse({ idleMinutes }).success).toBe(true);
  });

  it.each([4, 121, 20.5])('E76: refuses an idle time of %p minutes', (idleMinutes) => {
    expect(ServerSettingsChange.safeParse({ idleMinutes }).success).toBe(false);
  });

  it.each([1536, 3072, 3584])('E72: accepts %i MiB per container', (memoryPerContainerMib) => {
    expect(ServerSettingsChange.safeParse({ memoryPerContainerMib }).success).toBe(true);
  });

  it.each([1024, 3000])('E72: refuses %i MiB, below 1.5 GiB or off the 0.5 GiB steps', (mib) => {
    expect(ServerSettingsChange.safeParse({ memoryPerContainerMib: mib }).success).toBe(false);
  });

  it('refuses a change without a field and a field that is no setting', () => {
    expect(ServerSettingsChange.safeParse({}).success).toBe(false);
    expect(ServerSettingsChange.safeParse({ idleMinutes: 20, theme: 'dark' }).success).toBe(false);
  });
});

describe('suggestedTaubeSessions', () => {
  it('§8.4: suggests 1 session per 0.75 GiB and at least 1', () => {
    expect(suggestedTaubeSessions(3072)).toBe(4);
    expect(suggestedTaubeSessions(1536)).toBe(2);
    expect(suggestedTaubeSessions(512)).toBe(1);
  });
});
