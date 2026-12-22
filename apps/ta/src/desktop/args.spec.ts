import { describe, expect, it } from 'bun:test';
import { parseDesktopArgs, parseSuperviseArgs } from './args';

describe('parseDesktopArgs', () => {
  it('reads mode, geometry and idle minutes as the server passes them', () => {
    expect(parseDesktopArgs(['desktop', 'control', '1280x800', '10'])).toEqual({
      mode: 'control',
      geometry: { width: 1280, height: 800 },
      idleMinutes: 10,
    });
    expect(parseDesktopArgs(['desktop', 'view', '1024x768', '1'])?.mode).toBe('view');
  });

  it.each([
    [['desktop', 'admin', '1280x800', '10']],
    [['desktop', 'view', '1280x800']],
    [['desktop', 'view', '1280x800', '10', 'extra']],
    [['desktop', 'view', '99999x800', '10']],
    [['desktop', 'view', '100x100', '10']],
    [['desktop', 'view', '1280X800', '10']],
    [['desktop', 'view', '1280x800', '0']],
    [['desktop', 'view', '1280x800', '1441']],
    [['desktop', 'view', '1280x800', '1.5']],
    [['supervise', '1280x800', '10']],
  ])('rejects %j', (argv) => {
    expect(parseDesktopArgs(argv)).toBeUndefined();
  });
});

describe('parseSuperviseArgs', () => {
  it('reads geometry and idle minutes', () => {
    expect(parseSuperviseArgs(['supervise', '1280x800', '10'])).toEqual({
      geometry: { width: 1280, height: 800 },
      idleMinutes: 10,
    });
    expect(parseSuperviseArgs(['supervise', '1280x800'])).toBeUndefined();
  });
});
