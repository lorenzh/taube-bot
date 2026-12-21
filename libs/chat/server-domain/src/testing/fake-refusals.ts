import type { SessionStatus } from '@losoft/taube/contract';
import type { CommandFailure } from '@taube-bot/platform/taube';
import { TAUBE_ERROR } from '@taube-bot/platform/taube';

/**
 * Taube's refusals as the real CLI (0.8.1-next.270) gives them: exit 1, the message on stderr,
 * and for a dispatch the failure code from the JSON on stdout. The integration tests of
 * `fake-parity.integration.spec.ts` hold the fake to them.
 */
export const refusal = (stderr: string, failureCode?: string): CommandFailure => ({
  ok: false,
  code: TAUBE_ERROR.commandFailed,
  exitCode: 1,
  stderr: `taube: ${stderr}\n`,
  ...(failureCode === undefined ? {} : { failureCode }),
});

/** Another job under a request ID Taube already knows. */
export const requestIdConflict = (requestId: string) =>
  refusal(
    `Request ID ${requestId} already exists for this dispatcher and names a different request.`,
    'request_id_conflict',
  );

/** Taube cannot tell whether the first attempt of the request ID started its adapter. */
export const requestStartUncertain = () =>
  refusal("The original worker's start could not be verified.", 'request_start_uncertain');

/**
 * A follow-up Taube sent without getting a receipt (`FollowUpReceiptUnknown`): stdout says
 * `promptDelivered: null` and carries no failure code.
 */
export const followUpReceiptUnknown = (): CommandFailure => ({
  ...refusal('No queue receipt was received; delivery is unknown.'),
  deliveryUnknown: true,
});

/** A follow-up with a request ID to a run that still runs would only queue a turn on it. */
export const queuedFollowUp = (sessionId: string) =>
  refusal(
    `A queued follow-up cannot claim --request-id. Use sessions wait ${sessionId} to collect this run.`,
  );

export const notFound = (sessionId: string) =>
  refusal(`Session ${sessionId} was not found in the selected scope.`);

/** A stop of a run that has ended. */
export const alreadyEnded = (sessionId: string, status: SessionStatus) =>
  refusal(`Session ${sessionId} is ${status}.`);

export const UNCERTAIN_FAILURES = {
  request_start_uncertain: requestStartUncertain,
  request_id_conflict: () => requestIdConflict('the-request'),
} as const;

export type UncertainFailure = keyof typeof UNCERTAIN_FAILURES;

/** The `error` texts of Taube's records. */
export const RECORD_ERRORS = {
  stopped: 'Interrupted by session stop request.',
  ownerLost: 'Owner lost: no lease renewal.',
  loadUnsupported: 'The adapter does not support session/load or session/resume.',
} as const;
