import { describe, expect, it } from 'bun:test';
import { AUDIT_LIMITS } from '@taube-bot/audit/contracts';
import { AgentCreateEntryInput, SetValuesInput, UserUpdateEntryInput } from './inputs';
import { interpretersIn } from './interpreters';
import { VAULT_LIMITS } from './vault.constants';

const REQUEST = {
  name: 'github',
  description: 'Pull requests of the synthetic repo',
  type: 'cli-token' as const,
  host: 'GitHub.com',
  programs: ['gh', 'git'],
  secretFields: ['pat'],
};

describe('AgentCreateEntryInput', () => {
  it('§5.2: takes name, description, type, host, programs and field names', () => {
    expect(AgentCreateEntryInput.parse(REQUEST)).toEqual({
      ...REQUEST,
      host: 'github.com',
      openFields: {},
    });
  });

  it('§5.1 rule 3: an agent request that carries a secret value is refused', () => {
    const withValue = { ...REQUEST, values: { pat: 'synthetic-token' } };

    expect(AgentCreateEntryInput.safeParse(withValue).success).toBe(false);
  });

  it('§5.3: names cannot hold a dot, which separates entry and field in vault run', () => {
    expect(AgentCreateEntryInput.safeParse({ ...REQUEST, name: 'git.hub' }).success).toBe(false);
    expect(AgentCreateEntryInput.safeParse({ ...REQUEST, secretFields: ['p.at'] }).success).toBe(
      false,
    );
  });

  it('§5.2: a program is a base name, never a path', () => {
    const request = { ...REQUEST, programs: ['/usr/bin/gh'] };

    expect(AgentCreateEntryInput.safeParse(request).success).toBe(false);
  });

  it('§6: a field cannot take the name of an entry attribute the audit records', () => {
    const request = { ...REQUEST, secretFields: ['description'] };

    expect(AgentCreateEntryInput.safeParse(request).success).toBe(false);
  });

  it('§5.2: a secret field may be called constructor when no open field is', () => {
    expect(
      AgentCreateEntryInput.safeParse({ ...REQUEST, secretFields: ['constructor'] }).success,
    ).toBe(true);
  });

  it('§6: an open and a secret field cannot share a name', () => {
    const request = { ...REQUEST, openFields: { pat: 'visible' } };

    expect(AgentCreateEntryInput.safeParse(request).success).toBe(false);
  });
});

describe('UserUpdateEntryInput', () => {
  it('refuses a request that changes nothing', () => {
    expect(UserUpdateEntryInput.safeParse({ confirmInterpreters: true }).success).toBe(false);
  });
});

describe('SetValuesInput', () => {
  const rulesHash = 'a'.repeat(64);

  it('§5.2: needs the rules hash the app showed', () => {
    expect(SetValuesInput.safeParse({ values: { pat: 'synthetic' } }).success).toBe(false);
    expect(SetValuesInput.safeParse({ rulesHash, values: { pat: 'synthetic' } }).success).toBe(
      true,
    );
  });

  it('§5.2: refuses a value with a lone surrogate instead of replacing it', () => {
    expect(SetValuesInput.safeParse({ rulesHash, values: { pat: 'token\uD800' } }).success).toBe(
      false,
    );
    expect(SetValuesInput.safeParse({ rulesHash, values: { pat: 'token-🔑' } }).success).toBe(true);
  });

  it('§5.2: refuses a value over 64 KiB whole', () => {
    const values = { pat: 'x'.repeat(VAULT_LIMITS.secretValueBytes + 1) };

    expect(SetValuesInput.safeParse({ rulesHash, values }).success).toBe(false);
  });
});

describe('interpretersIn', () => {
  it('§5.2: finds shells and interpreters, also with a version suffix', () => {
    const programs = ['gh', 'bash', 'python3', 'python3.12', 'perl5.36', 'nodejs', 'git'];

    expect(interpretersIn(programs)).toEqual(['bash', 'python3', 'python3.12', 'perl5.36']);
  });
});

describe('VAULT_LIMITS', () => {
  it('§6: stay within the audit caps, so the audit never refuses an accepted change', () => {
    expect(VAULT_LIMITS.name).toBeLessThanOrEqual(AUDIT_LIMITS.name);
    expect(VAULT_LIMITS.host).toBeLessThanOrEqual(AUDIT_LIMITS.name);
    expect(VAULT_LIMITS.program).toBeLessThanOrEqual(AUDIT_LIMITS.name);
    expect(VAULT_LIMITS.description).toBeLessThanOrEqual(AUDIT_LIMITS.fieldValue);
    expect(VAULT_LIMITS.openFieldValue).toBeLessThanOrEqual(AUDIT_LIMITS.fieldValue);
    // One change event may remove every open field, add as many, and change name,
    // description and output mode.
    expect(2 * VAULT_LIMITS.openFields + 3).toBeLessThanOrEqual(AUDIT_LIMITS.openFields);
    expect(VAULT_LIMITS.programs).toBeLessThanOrEqual(AUDIT_LIMITS.listItems);
    expect(VAULT_LIMITS.secretFields).toBeLessThanOrEqual(AUDIT_LIMITS.listItems);
  });
});
