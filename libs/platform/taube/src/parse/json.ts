import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type * as z from 'zod';
import { TAUBE_ERROR } from '../error-codes.constants';

export type ParseResult<Value> = Result<Value, typeof TAUBE_ERROR.invalidOutput>;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Text that is not JSON, or does not match the schema, is `invalid-output`. */
export function parseWith<Schema extends z.ZodType>(
  text: string,
  schema: Schema,
): ParseResult<z.output<Schema>> {
  const parsed = schema.safeParse(parseJson(text));
  return parsed.success ? ok(parsed.data) : err(TAUBE_ERROR.invalidOutput);
}
