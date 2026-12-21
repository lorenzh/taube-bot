import { describe, expect, it } from 'bun:test';
import { configArgvs, configGetArgv, effectiveConfigArgv } from './config';

const ALLOW = 'read,edit,delete,move,search,execute,think,fetch,switch_mode,other';

describe('configArgvs', () => {
  it('§10.2: sets the permission mode, all ten allowances, the session modes and the limits', () => {
    expect(configArgvs({ maxSessions: 4 })).toEqual([
      ['taube', 'config', 'set', 'defaults.permissionMode', 'deny'],
      ['taube', 'config', 'set', 'defaults.allow', ALLOW],
      ['taube', 'config', 'set', 'defaults.targets.claude', '{"sessionMode":"acceptEdits"}'],
      ['taube', 'config', 'set', 'defaults.targets.codex', '{"sessionMode":"workspace-write"}'],
      ['taube', 'config', 'set', 'maxSessions', '4'],
      ['taube', 'config', 'set', 'queueTimeoutMs', '600000'],
    ]);
  });

  it('§10.2: sets the Grok mode only when the setting has one', () => {
    const calls = configArgvs({ maxSessions: 8, grokSessionMode: 'synthetic-mode' });

    expect(calls).toContainEqual([
      'taube',
      'config',
      'set',
      'defaults.targets.grok',
      '{"sessionMode":"synthetic-mode"}',
    ]);
    expect(calls).toContainEqual(['taube', 'config', 'set', 'maxSessions', '8']);
    expect(configArgvs({ maxSessions: 8 }).flat().join(' ')).not.toContain('grok');
  });
});

describe('config reads', () => {
  it('§10: shows the effective configuration of a backend as JSON', () => {
    expect(effectiveConfigArgv('codex')).toEqual([
      'taube',
      'config',
      'list',
      '--effective',
      '--target',
      'codex',
      '--output',
      'json',
    ]);
  });

  it('§10: reads one key', () => {
    expect(configGetArgv('maxSessions')).toEqual([
      'taube',
      'config',
      'get',
      'maxSessions',
      '--output',
      'json',
    ]);
  });
});
