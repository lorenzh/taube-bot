import { err } from '@taube-bot/shared/contracts';
import type { z } from 'zod';
import { LAUNCHER_CLIENT_ERROR, type LauncherClientResult } from '../error-codes.constants';
import { parseWith } from '../http/parse-json';
import { ndjsonLines } from './ndjson';

const EMPTY_BODY = new ReadableStream<Uint8Array>({ start: (controller) => controller.close() });

/**
 * The lines of a response as values checked with `schema`. A line that is not
 * JSON or does not match ends the stream with `invalid-response`, and so does a
 * connection that breaks (`unreachable`); both close the connection. The stream
 * ends without an item when the launcher closes it or when the caller aborts.
 */
export async function* streamItems<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
  caller: AbortSignal | undefined,
): AsyncGenerator<LauncherClientResult<z.output<Schema>>> {
  try {
    for await (const line of ndjsonLines(response.body ?? EMPTY_BODY)) {
      const item = parseWith(line, schema);
      yield item;
      if (!item.ok) return;
    }
  } catch {
    if (caller?.aborted !== true) yield err(LAUNCHER_CLIENT_ERROR.unreachable);
  }
}
