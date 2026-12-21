import { describe, expect, it } from 'vitest';
import { highlight, previews } from './highlight';

describe('§11.2: text in the selected search result', () => {
  it('marks each complete search term in any order and keeps the original spelling', () => {
    const body = 'Freitagabend: Überblick am Freitag.\nFREITAG!';
    const parts = highlight(body, ' freitag   Überblick ');
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual([
      'Überblick',
      'Freitag',
      'FREITAG',
    ]);
    expect(parts.map((p) => p.text).join('')).toBe(body);
  });

  it('keeps combining characters and non-Latin text intact', () => {
    const body = '🚆 Café / CAFE\u0301 / 東京 / かな / がな';
    const parts = highlight(body, 'cafe 東京 かな');
    expect(parts.filter((p) => p.match).map((p) => p.text)).toEqual([
      'Café',
      'CAFE\u0301',
      '東京',
      'かな',
    ]);
    expect(parts.map((p) => p.text).join('')).toBe(body);
  });

  it('treats metacharacters as punctuation and preserves markup as plain text', () => {
    const body = '<b>test</b> tester';
    expect(highlight(body, '[(test.*')).toEqual([
      { text: '<b>', match: false },
      { text: 'test', match: true },
      { text: '</b> tester', match: false },
    ]);
  });

  it('keeps an unmatched message unchanged', () => {
    for (const query of ['   ', 'other', '*']) {
      expect(highlight('unrelated', query)).toEqual([{ text: 'unrelated', match: false }]);
    }
  });
});

it('§11.2: highlights a page of separate excerpts, including repeated and clipped hits', () => {
  const page = [
    { excerpt: '… Zürich in the morning' },
    { excerpt: 'ZURICH – Zürich' },
    { excerpt: '… other words …' },
  ];
  const rows = previews(page, 'zurich');
  expect(rows.map((row) => row.hit)).toEqual(page);
  expect(rows.map(({ parts }) => parts.filter((p) => p.match).map((p) => p.text))).toEqual([
    ['Zürich'],
    ['ZURICH', 'Zürich'],
    [],
  ]);
});
