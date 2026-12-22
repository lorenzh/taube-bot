import { exclusion, bytes } from './presentation';
it('translates only server-defined suffixes and preserves arbitrary labels', () => {
  expect(exclusion('Travel · budget · age')).toEqual({
    label: 'Travel · budget',
    key: 'memory.age',
  });
  expect(exclusion('Travel · superseded')).toEqual({ label: 'Travel', key: 'memory.superseded' });
  expect(exclusion('unexpected')).toEqual({ label: 'unexpected', key: 'memory.unknown' });
});
it('measures generated text in UTF-8 bytes', () => {
  expect(bytes({ topic: 'Ä', short: 'Ö', full: 'abc', sources: [123] })).toBe(7);
});

it('reserves the default property for the inline translation module loader', async () => {
  const { de } = await import('./de');
  const { en } = await import('./en');
  expect(de).not.toHaveProperty('default');
  expect(en).not.toHaveProperty('default');
});
