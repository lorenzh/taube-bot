import type { SessionRecord, TurnsSnapshot } from '@losoft/taube/contract';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import { mainScope, type Scope } from '../argv/scope';
import { listArgv, stopArgv, turnsArgv, waitArgv } from '../argv/sessions';
import { parseStopReceipt, type StopReceipt } from '../parse/receipts';
import { parseSessionList, parseWaitedSessions, type WaitedSession } from '../parse/sessions';
import { parseTurnsSnapshot } from '../parse/turns';
import type { TaubeResult } from '../result';
import type { Launcher } from '../run/execute';
import { runParsed } from '../run/parsed';

/** A call about one session in an agent's container; without a scope it is the main agent's run. */
export interface SessionCall {
  readonly agentId: AgentId;
  readonly sessionId: TaubeSessionId;
  readonly scope?: Scope;
  /** Ends a wait that takes too long; `sessions wait` has no limit of its own. */
  readonly signal?: AbortSignal;
}

export interface ListCall {
  readonly agentId: AgentId;
  readonly scope?: Scope;
  readonly status?: string;
}

export interface SessionCalls {
  stopSession(call: SessionCall): Promise<TaubeResult<StopReceipt>>;
  listSessions(call: ListCall): Promise<TaubeResult<SessionRecord[]>>;
  /** Returns once the session has ended, with its answer. */
  waitForSession(call: SessionCall): Promise<TaubeResult<WaitedSession[]>>;
  readTurns(call: SessionCall): Promise<TaubeResult<TurnsSnapshot>>;
}

export const scopeOf = ({
  agentId,
  scope,
}: {
  agentId: AgentId;
  scope?: Scope | undefined;
}): Scope => scope ?? mainScope(agentId);

export function sessionCalls(launcher: Launcher): SessionCalls {
  return {
    stopSession: (call) =>
      runParsed(
        launcher,
        { agentId: call.agentId, argv: stopArgv(call.sessionId, scopeOf(call)) },
        parseStopReceipt,
      ),
    listSessions: (call) =>
      runParsed(
        launcher,
        { agentId: call.agentId, argv: listArgv(scopeOf(call), call.status) },
        parseSessionList,
      ),
    waitForSession: (call) =>
      runParsed(
        launcher,
        { agentId: call.agentId, argv: waitArgv(call.sessionId, scopeOf(call)) },
        parseWaitedSessions,
        call.signal,
      ),
    readTurns: (call) =>
      runParsed(
        launcher,
        { agentId: call.agentId, argv: turnsArgv(call.sessionId, scopeOf(call)) },
        parseTurnsSnapshot,
      ),
  };
}
