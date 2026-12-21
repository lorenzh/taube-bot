import type { WaitedSession } from '@taube-bot/platform/taube';
import type { TaubeSessionId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { READER_DRAIN_MS } from '../chat.constants';
import type { ActiveTurn } from './active-turns';
import type { AnswerState } from './answer-state';
import { readAnswer } from './read-answer';
import { sleep } from './sleep';
import { waitForEnd } from './wait-for-end';

/** How a run ended: Taube's record, or none when the turn was halted or the end was lost. */
export interface RunEnd {
  readonly record: WaitedSession | undefined;
  readonly answer: AnswerState;
}

/**
 * Sends the live answer to the app while it waits for Taube to report the run's end
 * (spec §9.4 steps 3 and 4). Only that report ends a run: Taube refuses a follow-up with a
 * request ID to a run that still runs (exit 1), because a follow-up queued on a running run
 * cannot claim a request ID.
 */
export async function followRun(
  deps: ChatDependencies,
  turn: ActiveTurn,
  sessionId: TaubeSessionId,
): Promise<RunEnd> {
  const reading = new AbortController();
  const stopReading = () => reading.abort();
  turn.halt.signal.addEventListener('abort', stopReading, { once: true });
  const reader = readAnswer(deps, { turn, sessionId, signal: reading.signal });
  const record = await waitForEnd(deps, {
    agentId: turn.agentId,
    sessionId,
    signal: turn.halt.signal,
  });
  // The stream ends with the session; give it a moment to deliver its last lines.
  if (record !== undefined) {
    await Promise.race([reader.done, sleep(deps.clock, READER_DRAIN_MS, reading.signal)]);
  }
  reading.abort();
  await reader.done;
  turn.halt.signal.removeEventListener('abort', stopReading);
  return { record, answer: reader.state };
}
