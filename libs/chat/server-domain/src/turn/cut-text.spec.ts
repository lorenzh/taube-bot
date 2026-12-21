import { describe, expect, it } from 'bun:test';
import { cutAtCodePoint, cutWithEllipsis, splitAtCodePoints } from './cut-text';

const EMOJI = '😀'; // two UTF-16 code units

describe('cut-text', () => {
  it('§9.4: never splits a surrogate pair at the cut', () => {
    expect(cutAtCodePoint(`ab${EMOJI}`, 3)).toBe('ab');
    expect(cutAtCodePoint(`ab${EMOJI}`, 4)).toBe(`ab${EMOJI}`);
    expect(cutWithEllipsis(`a${EMOJI}bc`, 3, '…')).toBe('a…');
  });

  it('§11.5: splits a long text into pieces that each hold whole characters', () => {
    const parts = splitAtCodePoints(`a${EMOJI}${EMOJI}`, 2);

    expect(parts).toEqual(['a', EMOJI, EMOJI]);
    expect(parts.join('')).toBe(`a${EMOJI}${EMOJI}`);
  });
});
