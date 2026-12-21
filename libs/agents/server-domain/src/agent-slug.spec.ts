import { describe, expect, it } from 'bun:test';
import type { Result } from '@taube-bot/shared/contracts';
import { chooseAgentId, slugFromName } from './agent-slug';

const NOTHING_TAKEN = () => false;

describe('slugFromName', () => {
  it.each([
    ['Mira', 'mira'],
    ['Research Bot 2', 'research-bot-2'],
    ['Jörg Müller', 'joerg-mueller'],
    ['Straße', 'strasse'],
    ['Andréa', 'andrea'],
    ['  Café — Ops!  ', 'cafe-ops'],
  ])('§9.1: %p gives the slug %p', (name, slug) => {
    expect(slugFromName(name)).toBe(slug);
  });
});

describe('chooseAgentId', () => {
  it('§9.1: a taken slug gets the first free suffix', () => {
    const taken = new Set(['mira', 'mira-2']);

    expect<Result<string, string>>(chooseAgentId('Mira', (id) => taken.has(id))).toEqual({
      ok: true,
      value: 'mira-3',
    });
  });

  it.each([
    ['64 × a', 'a'.repeat(64), 'a'.repeat(63)],
    ['32 × ä', 'ä'.repeat(32), `${'ae'.repeat(31)}a`],
    ['64 × ﬃ', 'ﬃ'.repeat(64), `${'ffi'.repeat(21)}`],
  ])('§8.1: the ID of %s fits a container name in 63 characters', (_, name, id) => {
    expect<Result<string, string>>(chooseAgentId(name, NOTHING_TAKEN)).toEqual({
      ok: true,
      value: id,
    });
  });

  it('§8.1: a taken 63-character slug gets a suffix within 63 characters, without a double dash', () => {
    const slug = `${'a'.repeat(60)}-bc`;
    const taken = new Set([slug]);

    expect<Result<string, string>>(chooseAgentId(slug, (id) => taken.has(id))).toEqual({
      ok: true,
      value: `${'a'.repeat(60)}-2`,
    });
  });

  it('§9.1: the slug taube is reserved', () => {
    expect(chooseAgentId('TAUBE', NOTHING_TAKEN)).toEqual({
      ok: false,
      code: 'agents.reserved-id',
    });
  });

  it('§9.1: a name without letters or digits gives no ID', () => {
    expect(chooseAgentId('🕊️ ✨', NOTHING_TAKEN)).toEqual({
      ok: false,
      code: 'agents.invalid-name',
    });
  });
});
