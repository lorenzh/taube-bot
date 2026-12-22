import { sessionFailure } from './session-failure';
import { CHAT_ERROR, CHAT_TEXT_MAX_CHARS } from '@taube-bot/chat/contracts';
import type { ActiveTurn } from './active-turns';
import { toolsOf } from './answer-state';
import type { TurnOutcome } from './attempt-run';
import type { RunEnd } from './follow-run';
import type { MessageFields } from './messages';

type Status = Pick<MessageFields, 'status' | 'abortReason' | 'errorCode'>;

const COMPLETE: Status = { status: 'complete', abortReason: null, errorCode: null };
const failed = (errorCode: string): Status => ({ status: 'failed', abortReason: null, errorCode });

/**
 * Status of the answer. An aborted turn is "abgebrochen" whatever Taube recorded for the
 * stopped run; otherwise Taube's record decides, and a run without one is lost.
 */
function statusOf(turn: ActiveTurn, { record }: RunEnd): Status {
  if (turn.abortReason !== undefined) {
    return { status: 'aborted', abortReason: turn.abortReason, errorCode: null };
  }
  switch (record?.status) {
    case 'completed':
      return COMPLETE;
    case 'interrupted':
      return { status: 'aborted', abortReason: null, errorCode: null };
    case 'failed':
      return failed(sessionFailure(record.failure?.code) ?? CHAT_ERROR.runFailed);
    default:
      return failed(CHAT_ERROR.runLost);
  }
}

/** The final answer of Taube's record, else the text received live (spec §9.4 step 5). */
function textOf({ record, answer }: RunEnd): string | undefined {
  const final = record?.result?.text;
  if (final !== undefined) return final.length > CHAT_TEXT_MAX_CHARS ? undefined : final;
  return answer.tooLarge ? undefined : answer.text;
}

function runFields(turn: ActiveTurn, outcome: TurnOutcome, end: RunEnd): MessageFields {
  const text = textOf(end);
  const status = text === undefined ? failed(CHAT_ERROR.answerTooLarge) : statusOf(turn, end);
  return {
    ...status,
    ...toolsOf(end.answer),
    chatSessionId: outcome.chatSessionId,
    kind: turn.entry.feedbackSession?.startsWith('routine:') ? 'routine' : turn.entry.kind,
    text: text ?? '',
    taubeSessionId: outcome.sessionId ?? null,
    turnNumber: end.record?.turnNumber ?? end.answer.turn ?? null,
  };
}

/** The answer message of a turn (spec §9.4 steps 4 and 5). */
export function answerFields(turn: ActiveTurn, outcome: TurnOutcome): MessageFields {
  if (outcome.end !== undefined) return runFields(turn, outcome, outcome.end);
  const status =
    outcome.errorCode !== undefined && turn.abortReason === undefined
      ? failed(outcome.errorCode)
      : { status: 'aborted' as const, abortReason: turn.abortReason ?? null, errorCode: null };
  return {
    ...status,
    chatSessionId: outcome.chatSessionId,
    kind: turn.entry.feedbackSession?.startsWith('routine:') ? 'routine' : turn.entry.kind,
    text: '',
    taubeSessionId: null,
    turnNumber: null,
  };
}
