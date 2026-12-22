import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

/**
 * Error codes of the chat (spec §9.4). Besides answers of the API, the codes of failed turns
 * and of notices sit on chat messages (`errorCode`), so the app shows why.
 */
export const CHAT_ERROR = {
  agentNotFound: 'chat.agent-not-found',
  sessionNotFound: 'chat.session-not-found',
  sessionBusy: 'chat.session-busy',
  sessionUnavailable: 'chat.session-unavailable',
  messageNotFound: 'chat.message-not-found',
  /** "Stopp" while no turn of the main agent runs. */
  noTurnRunning: 'chat.no-turn-running',
  /** Taube or the launcher refused the dispatch of the turn. */
  loginExpired: 'chat.login-expired',
  memoryRegistrationFailed: 'chat.memory-registration-failed',
  dispatchFailed: 'chat.dispatch-failed',
  /**
   * The dispatch failed in a way that leaves open whether Taube started the run (receipt
   * lost twice, `request_start_uncertain`, `request_id_conflict`); no second run is started.
   */
  dispatchUncertain: 'chat.dispatch-uncertain',
  /** Taube reported the run of the turn as failed. */
  runFailed: 'chat.run-failed',
  /** The end of the run could not be read; the turn is closed without its answer. */
  runLost: 'chat.run-lost',
  /** A Grok agent has no session mode in the settings yet (spec §10.2, U5). */
  sessionModeMissing: 'chat.session-mode-missing',
  /** The answer is longer than `CHAT_TEXT_MAX_CHARS`; it is not stored. */
  answerTooLarge: 'chat.answer-too-large',
  /** The agent is being deleted; the chat takes no new message (spec §9.1). */
  agentDeleting: 'chat.agent-deleting',
  /** The turn broke on an unexpected error of the server; its run was stopped. */
  turnFailed: 'chat.turn-failed',
  /** Notice: Taube refused to stop the run twice; the turn ends without waiting for it. */
  stopFailed: 'chat.stop-failed',
  /** Notice: continuing failed, so the turn ran in a new session with handover (spec §9.4). */
  continueFailed: 'chat.continue-failed',
} as const satisfies ErrorCatalog<'chat'>;

export type ChatErrorCode = ErrorCode<typeof CHAT_ERROR>;
