import { err, ok } from '@taube-bot/shared/contracts';
import type * as z from 'zod';
import { LAUNCHER_CLIENT_ERROR, type LauncherClientResult } from '../error-codes.constants';

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Text that is not JSON or does not match the schema is `invalid-response`. */
export function parseWith<Schema extends z.ZodType>(
  text: string,
  schema: Schema,
): LauncherClientResult<z.output<Schema>> {
  const parsed = schema.safeParse(parseJson(text));
  return parsed.success ? ok(parsed.data) : err(LAUNCHER_CLIENT_ERROR.invalidResponse);
}

/** A body read that is cut by the time limit or an abort throws; the transport maps that. */
export async function readJson<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
): Promise<LauncherClientResult<z.output<Schema>>> {
  return parseWith(await response.text(), schema);
}
