import * as z from 'zod';
import { parseWith } from './json';

/** The JSON a failed dispatch prints on stdout: `failure.code` names the cause. */
const FailedOutput = z.looseObject({ failure: z.looseObject({ code: z.string().min(1) }) });

/**
 * Taube's failure code from the stdout of a failed command, such as `request_id_conflict`.
 * Taube prints the code there, not on stderr, where only the message goes; `undefined` when
 * stdout holds no such object (a refusal that prints only to stderr).
 */
export function failureCodeOf(stdout: string): string | undefined {
  const parsed = parseWith(stdout, FailedOutput);
  return parsed.ok ? parsed.value.failure.code : undefined;
}
