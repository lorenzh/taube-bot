import { expect, test } from 'bun:test';
import { readPolicy, requireBrowser } from './policy';

test('browser automation requires both opt-in and a desktop', () => {
  const enabled = {
    desktop: true,
    browser: true,
    takeover: true,
    resolution: '1600x900',
    idleMinutes: 12,
  };
  const read = (changes: object) => readPolicy(() => JSON.stringify({ ...enabled, ...changes }));
  expect(requireBrowser(read({}))).toEqual({
    geometry: { width: 1600, height: 900 },
    idleMinutes: 12,
  });
  for (const patch of [
    { browser: false },
    { desktop: false },
    { resolution: 'invalid' },
    { idleMinutes: 0 },
  ])
    expect(() => requireBrowser(read(patch))).toThrow();
  expect(() => requireBrowser(readPolicy(() => '{'))).toThrow();
  const absent = readPolicy(() => {
    throw Object.assign(Error(), { code: 'ENOENT' });
  });
  expect(absent.desktop).toBeTrue();
  expect(() => requireBrowser(absent)).toThrow();
});
