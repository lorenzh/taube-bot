import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type * as z from 'zod';
import type { DockerFailure } from '../docker-types';

/** Pinned so the answers keep their shape; Docker Engine 25 and later serve it. */
export const DOCKER_API_VERSION = 'v1.44';

const NOT_FOUND = 404;
const CONFLICT = 409;
/** Docker's answer to starting a running or stopping a stopped container. */
const NOT_MODIFIED = 304;

export type DockerResult<Value> = Result<Value, DockerFailure>;

export function failureOf(status: number): DockerFailure {
  if (status === NOT_FOUND) return 'not-found';
  if (status === CONFLICT) return 'conflict';
  return 'failed';
}

export interface DockerHttp {
  readonly socketPath: string;
  /** Sends a request whose answer has no content the launcher needs. */
  send(method: string, path: string, body?: unknown): Promise<DockerResult<undefined>>;
  /** Sends a request and parses its JSON answer with `schema`. */
  json<Schema extends z.ZodType>(
    method: string,
    path: string,
    schema: Schema,
    body?: unknown,
  ): Promise<DockerResult<z.output<Schema>>>;
  /** Opens a streamed answer; the idle timeout is off, `signal` ends it. */
  stream(path: string, signal: AbortSignal): Promise<DockerResult<ReadableStream<Uint8Array>>>;
}

const url = (path: string): string => `http://docker/${DOCKER_API_VERSION}${path}`;

const jsonBody = (body: unknown): BunFetchRequestInit =>
  body === undefined
    ? {}
    : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } };

async function request(
  socketPath: string,
  init: BunFetchRequestInit & { readonly path: string },
): Promise<DockerResult<Response>> {
  const { path, ...rest } = init;
  try {
    const response = await fetch(url(path), { ...rest, unix: socketPath });
    if (response.ok || response.status === NOT_MODIFIED) {
      return ok(response);
    }
    await response.body?.cancel();
    return err(failureOf(response.status));
  } catch {
    return err('failed');
  }
}

/** Docker Engine API over its unix socket with Bun's `fetch`. */
export function createDockerHttp(socketPath: string): DockerHttp {
  return {
    socketPath,
    async send(method, path, body) {
      const response = await request(socketPath, { method, path, ...jsonBody(body) });
      if (response.ok) {
        await response.value.body?.cancel();
        return ok(undefined);
      }
      return response;
    },
    async json(method, path, schema, body) {
      const response = await request(socketPath, { method, path, ...jsonBody(body) });
      if (!response.ok) {
        return response;
      }
      const parsed = schema.safeParse(await response.value.json().catch(() => undefined));
      return parsed.success ? ok(parsed.data) : err('failed');
    },
    async stream(path, signal) {
      const response = await request(socketPath, { method: 'GET', path, signal, timeout: false });
      if (!response.ok) {
        return response;
      }
      const { body } = response.value;
      return body === null ? err('failed') : ok(body);
    },
  };
}
