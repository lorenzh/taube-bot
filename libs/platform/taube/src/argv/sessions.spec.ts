import { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { describe, expect, it } from 'bun:test';
import { ALL_SCOPE, mainScope, subagentScope } from './scope';
import {
  listArgv,
  stopArgv,
  surfacesArgv,
  turnsArgv,
  turnsWatchArgv,
  versionArgv,
  waitArgv,
  watchAllArgv,
} from './sessions';

const SESSION = TaubeSessionId.parse('00000000-0000-4000-8000-0000000000aa');
const MAIN = mainScope(AgentId.parse('research'));
const DISPATCHER = ['--dispatcher', 'taube-bot:research'];

describe('main agent calls', () => {
  it('§10.2: reads an answer live with turns --watch --deltas', () => {
    expect(turnsWatchArgv(SESSION, MAIN)).toEqual([
      'taube',
      'sessions',
      'turns',
      SESSION,
      ...DISPATCHER,
      '--watch',
      '--deltas',
    ]);
  });

  it('§10.2: stops a run with sessions stop', () => {
    expect(stopArgv(SESSION, MAIN)).toEqual(['taube', 'sessions', 'stop', SESSION, ...DISPATCHER]);
  });

  it('§2.4: reconciles the runs of the main agent with sessions list of its dispatcher', () => {
    expect(listArgv(MAIN)).toEqual(['taube', 'sessions', 'list', ...DISPATCHER]);
  });

  it('§10.2: reads the version with taube --version', () => {
    expect(versionArgv()).toEqual(['taube', '--version']);
  });

  it.each(['claude', 'codex', 'grok'] as const)(
    '§10.2: probes %s with surfaces --models',
    (backend) => {
      expect(surfacesArgv(backend)).toEqual(['taube', 'surfaces', backend, '--models']);
    },
  );
});

describe('sub-agent calls', () => {
  it('§10.2: reads every session of the container with sessions watch --all', () => {
    expect(watchAllArgv()).toEqual(['taube', 'sessions', 'watch', '--all']);
  });

  it('§2.4: lists all sessions, or the ones of one run, optionally by status', () => {
    expect(listArgv(ALL_SCOPE)).toEqual(['taube', 'sessions', 'list', '--all']);
    expect(listArgv(subagentScope('run-1'), 'running')).toEqual([
      'taube',
      'sessions',
      'list',
      '--dispatcher',
      'run-1',
      '--status',
      'running',
    ]);
  });

  it('§10.2: takes the result of a sub-agent with sessions wait --exact --include-result', () => {
    expect(waitArgv(SESSION, subagentScope('run-1'))).toEqual([
      'taube',
      'sessions',
      'wait',
      SESSION,
      '--dispatcher',
      'run-1',
      '--exact',
      '--include-result',
    ]);
  });

  it('§10.2: a sub-agent without a dispatcher is read with --all', () => {
    expect(turnsArgv(SESSION, subagentScope(null))).toEqual([
      'taube',
      'sessions',
      'turns',
      SESSION,
      '--all',
    ]);
    expect(turnsWatchArgv(SESSION, subagentScope(null))).toEqual([
      'taube',
      'sessions',
      'turns',
      SESSION,
      '--all',
      '--watch',
      '--deltas',
    ]);
    expect(stopArgv(SESSION, subagentScope(null))).toEqual([
      'taube',
      'sessions',
      'stop',
      SESSION,
      '--all',
    ]);
  });
});
