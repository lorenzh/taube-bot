import { parseInput, SHARED_ERROR, err, type Result } from '@taube-bot/shared/contracts';
import type { Context } from 'hono';
import type * as z from 'zod';

/** Parses the JSON body against a schema; a body that is not JSON counts as invalid input. */
export async function readBody<Schema extends z.ZodType>(
  c: Context,
  schema: Schema,
): Promise<Result<z.output<Schema>, typeof SHARED_ERROR.invalidInput>> {
  try {
    return parseInput(schema, await c.req.json());
  } catch {
    return err(SHARED_ERROR.invalidInput);
  }
}
