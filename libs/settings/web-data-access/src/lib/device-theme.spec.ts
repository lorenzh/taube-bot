import { parseTheme } from './device-theme';

describe('parseTheme', () => {
  it('§11.3: reads the stored design', () => {
    expect(parseTheme('{"theme":"dark"}')).toBe('dark');
  });

  it('§11.3: falls back to System when nothing is stored', () => {
    expect(parseTheme(null)).toBe('system');
  });

  it.each(['not json', '{"theme":"blue"}', '[]'])(
    '§11.3: falls back to System for an invalid or foreign stored value %s',
    (raw) => {
      expect(parseTheme(raw)).toBe('system');
    },
  );
});
