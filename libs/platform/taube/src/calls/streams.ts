import type { SessionEvent, TurnDelta } from '@losoft/taube/contract';
import type { AgentId } from '@taube-bot/shared/contracts';
import { turnsWatchArgv, watchAllArgv } from '../argv/sessions';
import { parseDeltaLine } from '../parse/deltas';
import { parseSessionEventLine } from '../parse/session-events';
import type { TaubeResult } from '../result';
import type { Launcher } from '../run/execute';
import { openStream, type TaubeStream } from '../run/open-stream';
import { inSequence } from '../run/stream';
import { scopeOf, type SessionCall } from './sessions';

export interface StreamCalls {
  /** The answer live; ends with the session. Call `stop()` when the reader gives up early. */
  watchDeltas(
    call: SessionCall,
    signal?: AbortSignal,
  ): Promise<TaubeResult<TaubeStream<TurnDelta>>>;
  /** Every session of the container, as one stream; it never ends by itself. */
  watchSessions(
    agentId: AgentId,
    signal?: AbortSignal,
  ): Promise<TaubeResult<TaubeStream<SessionEvent>>>;
}

export function streamCalls(launcher: Launcher): StreamCalls {
  return {
    watchDeltas: (call, signal) =>
      openStream(
        launcher,
        { agentId: call.agentId, argv: turnsWatchArgv(call.sessionId, scopeOf(call)) },
        inSequence(parseDeltaLine),
        signal,
      ),
    watchSessions: (agentId, signal) =>
      openStream(launcher, { agentId, argv: watchAllArgv() }, parseSessionEventLine, signal),
  };
}
