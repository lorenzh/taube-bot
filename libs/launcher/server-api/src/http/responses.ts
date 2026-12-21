import {
  LAUNCHER_ERROR,
  NDJSON_CONTENT_TYPE,
  type LauncherErrorBody,
  type LauncherErrorCode,
} from '@taube-bot/platform/launcher-contracts';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

const STATUS: Readonly<Record<LauncherErrorCode, ContentfulStatusCode>> = {
  [LAUNCHER_ERROR.unauthorized]: 401,
  [LAUNCHER_ERROR.invalidRequest]: 400,
  [LAUNCHER_ERROR.roleMismatch]: 400,
  [LAUNCHER_ERROR.forbiddenContainer]: 403,
  [LAUNCHER_ERROR.mountRejected]: 403,
  [LAUNCHER_ERROR.containerNotFound]: 404,
  [LAUNCHER_ERROR.execNotFound]: 404,
  [LAUNCHER_ERROR.containerNotRunning]: 409,
  [LAUNCHER_ERROR.containerRunning]: 409,
  [LAUNCHER_ERROR.imageMissing]: 409,
  [LAUNCHER_ERROR.budgetExceeded]: 409,
  [LAUNCHER_ERROR.mountMissing]: 409,
  [LAUNCHER_ERROR.dockerFailed]: 502,
  [LAUNCHER_ERROR.execOutputOverflow]: 502,
};

export function errorResponse(c: Context, code: LauncherErrorCode): Response {
  return c.json<LauncherErrorBody>({ code }, STATUS[code]);
}

/**
 * Streams `items` as JSON lines. When the caller goes away, `onCancel` runs and
 * the iteration ends.
 */
export function ndjsonResponse<Item>(items: AsyncIterable<Item>, onCancel: () => void): Response {
  const iterator = items[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done === true) {
        controller.close();
      } else {
        controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
      }
    },
    async cancel() {
      onCancel();
      await iterator.return?.();
    },
  });
  return new Response(body, { headers: { 'Content-Type': NDJSON_CONTENT_TYPE } });
}
