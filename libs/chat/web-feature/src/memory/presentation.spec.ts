import { exclusion, bytes, metadata, summaryModel, effortLabel } from './presentation';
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

it('separates localized context metadata without rewriting memory titles or agent names', () => {
  expect(metadata('Travel · match · bot v1 · pinned', 'memory')).toEqual({
    title: 'Travel · match · bot v1',
    suffix: 'memory.pinned',
  });
  expect(metadata('Context', 'notice')).toEqual({ title: '', suffix: 'memory.contextFrame' });
  expect(metadata('Context', 'agent')).toEqual({ title: 'Context', suffix: null });
  expect(metadata('pending', 'agent')).toEqual({ title: 'pending', suffix: null });
  expect(metadata('Global', 'global')).toEqual({ title: '', suffix: null });
  expect(metadata('#3 · pending', 'fallback').suffix).toBe('memory.processing');
  for (const key of ['full', 'short', 'topic'])
    expect(metadata('#2 v1 · 2 · ' + key, 'summary').suffix).toBe('memory.' + key);
  expect(metadata('Title · bot v1 · match').suffix).toBe('memory.matched');
  expect(metadata('My · topic', 'memory').suffix).toBeNull();
});
it('labels known generation metadata while preserving model identifiers', () => {
  expect(summaryModel('extractive')).toBe('memory.localExtract');
  expect(summaryModel('manual')).toBe('memory.manual');
  expect(summaryModel('current-model')).toBeNull();
  expect(effortLabel('default')).toBe('memory.standard');
  expect(effortLabel('high')).toBe('memory.high');
  expect(effortLabel('custom')).toBeNull();
});
