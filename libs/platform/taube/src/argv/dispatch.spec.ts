import { AgentId, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { followUpArgv, newSessionArgv, type DispatchTarget } from './dispatch';

const AGENT = AgentId.parse('research');
const REQUEST = RequestId.parse('00000000-0000-4000-8000-000000000001');
const SESSION = TaubeSessionId.parse('00000000-0000-4000-8000-0000000000aa');

const COMMON_TAIL = [
  '--detach',
  '--request-id',
  REQUEST,
  '--dispatcher',
  'taube-bot:research',
  '--caller-harness',
  'taube-bot',
  '--caller-session-id',
  'research',
  '--cwd',
  '/workspace',
  '--installed-only',
  '--queue-timeout-ms',
  '7200000',
  '--permission-mode',
  'deny',
  ...[
    'read',
    'edit',
    'delete',
    'move',
    'search',
    'execute',
    'think',
    'fetch',
    'switch_mode',
    'other',
  ].flatMap((kind) => ['--allow', kind]),
];

const TARGETS: readonly (readonly [DispatchTarget, string])[] = [
  [{ backend: 'claude' }, 'acceptEdits'],
  [{ backend: 'codex' }, 'workspace-write'],
  [{ backend: 'grok', sessionMode: 'synthetic-mode' }, 'synthetic-mode'],
];

describe('newSessionArgv', () => {
  it('§10.2: a new Claude session carries the shared flags and the mode acceptEdits', () => {
    expect(
      newSessionArgv({ agentId: AGENT, target: { backend: 'claude' }, requestId: REQUEST }),
    ).toEqual(['taube', 'dispatch', 'claude', ...COMMON_TAIL, '--session-mode', 'acceptEdits']);
  });

  it.each(TARGETS)(
    '§10.2: %o has exactly one mode flag, --session-mode %s, and never --accept-edits',
    (target, mode) => {
      const argv = newSessionArgv({ agentId: AGENT, target, requestId: REQUEST });

      expect(argv.filter((arg) => /^--.*(mode|accept-edits)/.test(arg))).toEqual([
        '--permission-mode',
        '--session-mode',
      ]);
      expect(argv.at(-1)).toBe(mode);
      expect(argv).not.toContain('--accept-edits');
      expect(argv).not.toContain('--mode');
    },
  );

  it.each(TARGETS)(
    '§8.3: %o runs with permission mode deny and every ACP kind allowed',
    (target) => {
      const argv = newSessionArgv({ agentId: AGENT, target, requestId: REQUEST });

      expect(
        argv.slice(argv.indexOf('--permission-mode'), argv.indexOf('--permission-mode') + 2),
      ).toEqual(['--permission-mode', 'deny']);
      const allowed = argv.flatMap((arg, index) => (arg === '--allow' ? [argv[index + 1]] : []));
      expect(allowed).toEqual([
        'read',
        'edit',
        'delete',
        'move',
        'search',
        'execute',
        'think',
        'fetch',
        'switch_mode',
        'other',
      ]);
    },
  );

  it('§10.2: model and effort come right after the target, only when the agent sets them', () => {
    const argv = newSessionArgv({
      agentId: AGENT,
      target: { backend: 'codex' },
      requestId: REQUEST,
      model: 'synthetic-model',
      effort: 'high',
    });

    expect(argv.slice(0, 7)).toEqual([
      'taube',
      'dispatch',
      'codex',
      '--model',
      'synthetic-model',
      '--effort',
      'high',
    ]);
    expect(
      newSessionArgv({ agentId: AGENT, target: { backend: 'codex' }, requestId: REQUEST }),
    ).not.toContain('--model');
  });

  it('§10.2: every dispatch names the dispatcher and the caller, so none ends with caller_required', () => {
    const argv = newSessionArgv({
      agentId: AGENT,
      target: { backend: 'claude' },
      requestId: REQUEST,
    });
    const followUp = followUpArgv({ agentId: AGENT, sessionId: SESSION, requestId: REQUEST });

    for (const call of [argv, followUp]) {
      expect(call).toContain('taube-bot:research');
      expect(call.join(' ')).toContain('--caller-harness taube-bot --caller-session-id research');
    }
  });
});

describe('followUpArgv', () => {
  it('§10.2: a message in an existing session is a detached dispatch with the queue entry as request ID', () => {
    expect(followUpArgv({ agentId: AGENT, sessionId: SESSION, requestId: REQUEST })).toEqual([
      'taube',
      'dispatch',
      '--session',
      SESSION,
      '--detach',
      '--request-id',
      REQUEST,
      '--output',
      'json',
      '--queue-timeout-ms',
      '7200000',
      '--dispatcher',
      'taube-bot:research',
      '--caller-harness',
      'taube-bot',
      '--caller-session-id',
      'research',
    ]);
  });

  it('§10.2: a follow-up leaves permissions and the session mode to Taube', () => {
    const argv = followUpArgv({ agentId: AGENT, sessionId: SESSION, requestId: REQUEST });

    expect(argv).not.toContain('--session-mode');
    expect(argv).not.toContain('--permission-mode');
    expect(argv).not.toContain('--allow');
  });
});
it('registers only the internal stdio command for enabled memory tools', () => {
  for (const [target] of TARGETS) {
    const args = newSessionArgv({ target, agentId: AGENT, requestId: REQUEST, memoryTools: true });
    expect(args).toContain('--mcp-server');
    expect(JSON.parse(args[args.indexOf('--mcp-server') + 1] ?? '')).toEqual({
      name: 'memory',
      command: '/usr/local/bin/ta',
      args: ['memory', 'mcp'],
      env: [],
    });
  }
});
it('registers skill tools independently of memory', () => {
  for (const [target] of TARGETS) {
    const input = { target, agentId: AGENT, requestId: REQUEST, skillTools: true };
    const args = newSessionArgv(input);
    expect(JSON.parse(args[args.indexOf('--mcp-server') + 1] ?? '')).toEqual({
      name: 'skills',
      command: '/usr/local/bin/ta',
      args: ['skills', 'mcp'],
      env: [],
    });
    const both = newSessionArgv({ ...input, memoryTools: true });
    expect(both.filter((arg) => arg === '--mcp-server')).toHaveLength(4);
  }
});
it('registers the desktop browser and computer tools together with skill tools', () => {
  const servers = (args: string[]) =>
    args.flatMap((arg, index) =>
      arg === '--mcp-server' ? [JSON.parse(args[index + 1] ?? '') as Record<string, unknown>] : [],
    );
  for (const [target] of TARGETS) {
    const args = newSessionArgv({ target, agentId: AGENT, requestId: REQUEST, skillTools: true });
    expect(servers(args)).toEqual([
      { name: 'skills', command: '/usr/local/bin/ta', args: ['skills', 'mcp'], env: [] },
      { name: 'browser', command: '/usr/local/bin/ta', args: ['browser', 'mcp'], env: [] },
      { name: 'computer', command: '/usr/local/bin/ta', args: ['computer', 'mcp'], env: [] },
    ]);
    const plain = newSessionArgv({ target, agentId: AGENT, requestId: REQUEST, memoryTools: true });
    expect(servers(plain).map((server) => server['name'])).toEqual(['memory']);
  }
});
