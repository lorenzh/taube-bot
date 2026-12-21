import { describe, expect, it } from 'bun:test';
import { TRUSTED_TYPES_POLICY } from '@taube-bot/shared/contracts';
import { installDefaultPolicy } from './default-policy';
import type { TrustedTypeRules } from './trusted-types';

const ORIGIN = 'https://bot.example.org';

function install() {
  const created: Array<{ name: string; rules: TrustedTypeRules }> = [];
  installDefaultPolicy({
    origin: ORIGIN,
    factory: { createPolicy: (name, rules) => void created.push({ name, rules }) },
  });
  return created;
}

describe('installDefaultPolicy', () => {
  it('§10.4: creates the default policy once', () => {
    expect(install().map(({ name }) => name)).toEqual([TRUSTED_TYPES_POLICY.default]);
  });

  it('§10.4: passes the address of a worker of this origin and refuses another origin', () => {
    const rules = install()[0]?.rules;

    expect(rules?.createScriptURL?.('worker-ABC123.js')).toBe('worker-ABC123.js');
    expect(rules?.createScriptURL?.(`${ORIGIN}/worker.js`)).toBe(`${ORIGIN}/worker.js`);
    expect(() => rules?.createScriptURL?.('https://evil.example/worker.js')).toThrow(TypeError);
    expect(() => rules?.createScriptURL?.('//evil.example/worker.js')).toThrow(TypeError);
  });

  it('§10.4: writes an icon as HTML and refuses every other string', () => {
    const rules = install()[0]?.rules;
    const icon = '<svg viewBox="0 0 24 24"><path d="M0 0"></path></svg>';

    expect(rules?.createHTML?.(icon)).toBe(icon);
    expect(() => rules?.createHTML?.('<img src=x onerror=alert(1)>')).toThrow(TypeError);
  });

  it('does nothing in a browser without Trusted Types', () => {
    expect(() => installDefaultPolicy({ origin: ORIGIN, factory: undefined })).not.toThrow();
  });
});
