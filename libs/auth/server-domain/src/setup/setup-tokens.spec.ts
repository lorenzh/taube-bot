import { describe, expect, it } from 'bun:test';
import { createManualClock } from '@taube-bot/platform/server-kit';
import { createTestDatabase } from '../testing/test-database';
import { createSetupTokens } from './setup-tokens';

const START = new Date('2026-03-01T10:00:00.000Z');
const MINUTE = 60_000;

function setup() {
  const clock = createManualClock(START);
  const tokens = createSetupTokens({ db: createTestDatabase(), clock });
  return { clock, tokens };
}

describe('createSetupTokens', () => {
  it('§11.4: issues a random token that is valid for 30 min', () => {
    const { tokens } = setup();

    const first = tokens.issue();
    const second = tokens.issue();

    expect(first.token).not.toBe(second.token);
    expect(first.token.length).toBeGreaterThanOrEqual(32);
    expect(first.expiresAt).toBe('2026-03-01T10:30:00.000Z');
  });

  it('§11.4: a setup token expires after 30 min', () => {
    const { clock, tokens } = setup();
    const { token } = tokens.issue();

    clock.advance(30 * MINUTE - 1);
    expect(tokens.isValid(token)).toBe(true);
    clock.advance(1);

    expect(tokens.isValid(token)).toBe(false);
    expect(tokens.use(token)).toBe(false);
  });

  it('§11.4: a setup token can be used only once', () => {
    const { tokens } = setup();
    const { token } = tokens.issue();

    expect(tokens.use(token)).toBe(true);

    expect(tokens.use(token)).toBe(false);
    expect(tokens.isValid(token)).toBe(false);
  });

  it('§11.4: a new token replaces the one issued before', () => {
    const { tokens } = setup();
    const old = tokens.issue();

    const fresh = tokens.issue();

    expect(tokens.isValid(old.token)).toBe(false);
    expect(tokens.isValid(fresh.token)).toBe(true);
  });

  it('§11.4: refuses a token it never issued', () => {
    const { tokens } = setup();
    tokens.issue();

    expect(tokens.isValid('synthetic-guess')).toBe(false);
  });
});
