import * as z from 'zod';
import { parseWith } from './json';

/**
 * The JSON a failed dispatch prints on stdout. `failure.code` names the cause; `promptDelivered`
 * is `null` when Taube sent the prompt but got no receipt (`FollowUpReceiptUnknown`, which has
 * no failure code).
 */
const FailedOutput = z.looseObject({
  failure: z.looseObject({ code: z.string().min(1) }).optional(),
  promptDelivered: z.boolean().nullish(),
});

/** What the stdout of a failed command says beyond its exit code. */
export interface FailureDetails {
  readonly failureCode?: string;
  readonly deliveryUnknown?: true;
}

/**
 * Taube's failure details from the stdout of a failed command. Taube prints them there, not
 * on stderr, where only the message goes; empty when stdout holds no such object (a refusal
 * that prints only to stderr).
 */
export function failureDetailsOf(stdout: string): FailureDetails {
  const parsed = parseWith(stdout, FailedOutput);
  if (!parsed.ok) return {};
  const { failure, promptDelivered } = parsed.value;
  return {
    ...(failure === undefined ? {} : { failureCode: failure.code }),
    ...(promptDelivered === null ? { deliveryUnknown: true as const } : {}),
  };
}
