import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import { TAUBE_COMMAND, type TaubeBackend } from '../taube.constants';
import { scopeArgs, type Scope } from './scope';

const sessions = (...args: string[]): string[] => [TAUBE_COMMAND, 'sessions', ...args];

/** `taube sessions turns <id> <scope>`: the conversation as one JSON object. */
export const turnsArgv = (id: TaubeSessionId, scope: Scope): string[] =>
  sessions('turns', id, ...scopeArgs(scope));

/** The answer live, as incremental NDJSON lines (`TurnDelta`). */
export const turnsWatchArgv = (id: TaubeSessionId, scope: Scope): string[] => [
  ...turnsArgv(id, scope),
  '--watch',
  '--deltas',
];

export const stopArgv = (id: TaubeSessionId, scope: Scope): string[] =>
  sessions('stop', id, ...scopeArgs(scope));

export const listArgv = (scope: Scope, status?: string): string[] =>
  sessions('list', ...scopeArgs(scope), ...(status === undefined ? [] : ['--status', status]));

/** One stream per running container: every session in it (`SessionEvent` lines). */
export const watchAllArgv = (): string[] => sessions('watch', '--all');

export const waitArgv = (id: TaubeSessionId, scope: Scope): string[] =>
  sessions('wait', id, ...scopeArgs(scope), '--exact', '--include-result');

/** Models, efforts and session modes of a backend (JSON). */
export const surfacesArgv = (backend: TaubeBackend): string[] => [
  TAUBE_COMMAND,
  'surfaces',
  backend,
  '--models',
];

export const versionArgv = (): string[] => [TAUBE_COMMAND, '--version'];
