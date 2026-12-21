import { describe, expect, it } from 'bun:test';
import { CANARY } from '../testing';
import { maskPatterns } from './mask-patterns';
import { createStreamMasker, MASK } from './masker';

/** Everything a masker passes on for the chunks, in order. */
function maskAll(values: readonly string[], chunks: readonly string[]): string {
  const masker = createStreamMasker(values);
  return chunks.map((chunk) => masker.push(chunk)).join('') + masker.end();
}

const base64 = (text: string) => Buffer.from(text).toString('base64');

describe('masking (spec §5.3)', () => {
  it('§5.3: masks the value raw, base64, base64url, URL-encoded and JSON-escaped', () => {
    const value = 'syn/thetic+"token"?&=ä';
    const forms = [
      value,
      base64(value),
      Buffer.from(value).toString('base64url'),
      encodeURIComponent(value),
      JSON.stringify(value).slice(1, -1),
    ];

    for (const form of forms) {
      expect(maskAll([value], [`before ${form} after`])).toBe(`before ${MASK} after`);
    }
  });

  it('§5.3: masks the value inside the base64 of `user:value`, as curl -v shows Basic auth', () => {
    for (const user of ['u', 'us', 'usr', 'synthetic-user']) {
      const header = `Authorization: Basic ${base64(`${user}:${CANARY}`)}`;

      const masked = maskAll([CANARY], [header]);

      expect(masked).toContain(MASK);
      for (const length of [12, 16, 20]) {
        expect(masked).not.toContain(base64Core(`${user}:${CANARY}`).slice(-length));
      }
    }
  });

  it('§5.3: a value split across chunks at any position is masked', () => {
    const output = `line one\nsecret=${CANARY}\nline three\n`;
    for (let cut = 1; cut < output.length; cut += 1) {
      expect(maskAll([CANARY], [output.slice(0, cut), output.slice(cut)])).toBe(
        `line one\nsecret=${MASK}\nline three\n`,
      );
    }
  });

  it('§5.3: a value that arrives one character per chunk is masked', () => {
    const output = `a${CANARY}b${base64(CANARY)}c`;

    expect(maskAll([CANARY], [...output])).toBe(`a${MASK}b${MASK}c`);
  });

  it('§5.3: values shorter than 8 characters are masked as well', () => {
    expect(maskAll(['pin42'], ['your pin42 is set'])).toBe(`your ${MASK} is set`);
  });

  it('§5.3: masks complete short encodings even across chunks', () => {
    expect(maskAll(['ab'], ['Y', 'WI'])).toBe(MASK);
    expect(maskAll(['?'], ['%3', 'F'])).toBe(MASK);
    expect(maskAll(['\n'], ['\\', 'n'])).toBe(MASK);
  });

  it('§5.3: every value of a run is masked, the longest form first', () => {
    const masked = maskAll(
      ['first-synthetic', 'second-synthetic'],
      ['first-synthetic and second-synthetic'],
    );

    expect(masked).toBe(`${MASK} and ${MASK}`);
  });

  it('§5.3: output without a value passes unchanged once the stream ends', () => {
    const masker = createStreamMasker([CANARY]);

    const early = masker.push('plain output that is long enough to pass the window\n');

    expect(early.length).toBeGreaterThan(0);
    expect(early + masker.end()).toBe('plain output that is long enough to pass the window\n');
  });

  it('§5.3: output that stops inside a value passes on no part of it', () => {
    const killed = `token: ${CANARY.slice(0, 12)}`;

    expect(maskAll([CANARY], [killed])).toBe(`token: ${MASK}`);
  });

  it('§5.3: a character of two UTF-16 units is never split between two chunks', () => {
    const masker = createStreamMasker(['synthetic']);

    const first = masker.push('🔑'.repeat(20));

    expect(first.length % 2).toBe(0);
  });

  it('§5.3: a long output full of short values is masked in one pass', () => {
    const output = 'ab'.repeat(200_000);
    const started = performance.now();

    const masked = maskAll(['ab', CANARY], [output]);

    expect(masked).toBe(MASK.repeat(200_000));
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('§5.3: the encoded forms of a value are part of what is masked', () => {
    expect(maskPatterns(CANARY)).toEqual(
      expect.arrayContaining([CANARY, base64(CANARY), encodeURIComponent(CANARY)]),
    );
  });
});

/** The base64 of `text` without its padding. */
function base64Core(text: string): string {
  return base64(text).replace(/=+$/, '');
}
