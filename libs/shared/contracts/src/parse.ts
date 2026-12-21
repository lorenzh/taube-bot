import type * as z from 'zod';
import { SHARED_ERROR } from './error-codes.constants';
import { err, ok, type Result } from './result';

/** Checks input from outside (request, `ta` call, event) against a schema. */
export function parseInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): Result<z.output<Schema>, typeof SHARED_ERROR.invalidInput> {
  const parsed = schema.safeParse(input);
  return parsed.success ? ok(parsed.data) : err(SHARED_ERROR.invalidInput);
}
