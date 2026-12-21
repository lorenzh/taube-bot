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
