import { describe, expect, it } from 'bun:test';
import { VAULT_RUN_LIMITS } from './vault-run.constants';
import { VaultRunInput } from './vault-run';

const INPUT = {
  argv: ['gh', 'pr', 'list'],
  cwd: '/workspace',
  env: [{ variable: 'GH_TOKEN', entry: 'github', field: 'pat' }],
  stdin: null,
  forwardedEnv: { LANG: 'C.UTF-8', HOME: '/root' },
  dispatcher: 'session-1',
};

const accepts = (input: unknown) => VaultRunInput.safeParse(input).success;

describe('vault run input (spec §5.3 step 1)', () => {
  it('§5.3: the time limit is 5 min by default and at most 30 min', () => {
    expect(VaultRunInput.parse(INPUT).timeoutSeconds).toBe(VAULT_RUN_LIMITS.defaultTimeoutSeconds);
    expect(accepts({ ...INPUT, timeoutSeconds: 1800 })).toBe(true);
    expect(accepts({ ...INPUT, timeoutSeconds: 1801 })).toBe(false);
  });

  it('§5.3: only DISPLAY, LANG, TERM and HOME are passed on; PATH stays the image one', () => {
    expect(accepts({ ...INPUT, forwardedEnv: { PATH: '/tmp/attacker:/usr/bin' } })).toBe(false);
    expect(accepts({ ...INPUT, forwardedEnv: { LD_PRELOAD: '/tmp/x.so' } })).toBe(false);
  });

  it('§5.3: secret bindings cannot replace the image PATH or launcher exec ID', () => {
    for (const variable of ['PATH', 'TAUBE_BOT_EXEC_ID']) {
      const env = [{ variable, entry: 'github', field: 'pat' }];
      expect(accepts({ ...INPUT, env })).toBe(false);
    }
  });

  it('§5.3: a run names at least one value, each variable once', () => {
    expect(accepts({ ...INPUT, env: [] })).toBe(false);
    expect(accepts({ ...INPUT, env: [], stdin: { entry: 'github', field: 'pat' } })).toBe(true);
    expect(accepts({ ...INPUT, env: [INPUT.env[0], INPUT.env[0]] })).toBe(false);
  });

  it('§5.3: argv and cwd are what exec can take: no NUL byte, an absolute cwd, a program', () => {
    expect(accepts({ ...INPUT, argv: ['gh', 'pr\0list'] })).toBe(false);
    expect(accepts({ ...INPUT, argv: [''] })).toBe(false);
    expect(accepts({ ...INPUT, cwd: 'workspace' })).toBe(false);
    expect(accepts({ ...INPUT, argv: ['gh', ''] })).toBe(true);
  });

  it('§5.3: bindings, program, cwd and dispatcher have caps', () => {
    const binding = (index: number) => ({ variable: `V${index}`, entry: 'github', field: 'pat' });
    const many = Array.from({ length: VAULT_RUN_LIMITS.envBindings + 1 }, (_, index) =>
      binding(index),
    );

    expect(accepts({ ...INPUT, env: many })).toBe(false);
    expect(accepts({ ...INPUT, argv: ['x'.repeat(VAULT_RUN_LIMITS.pathChars + 1)] })).toBe(false);
    expect(accepts({ ...INPUT, cwd: `/${'x'.repeat(VAULT_RUN_LIMITS.pathChars)}` })).toBe(false);
    expect(
      accepts({ ...INPUT, dispatcher: 'x'.repeat(VAULT_RUN_LIMITS.dispatcherChars + 1) }),
    ).toBe(false);
  });
});
