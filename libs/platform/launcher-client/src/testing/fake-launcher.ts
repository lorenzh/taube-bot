import {
  ContainerName,
  EnsureRequest,
  ExecId,
  ExecInputRequest,
  ExecRequest,
  KillRequest,
  LAUNCHER_AUTH_HEADER,
  LAUNCHER_AUTH_SCHEME,
  LAUNCHER_ERROR,
  LAUNCHER_ROUTES,
  NDJSON_CONTENT_TYPE,
  type LauncherErrorBody,
  type LauncherErrorCode,
} from '@taube-bot/platform/launcher-contracts';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type * as z from 'zod';

// Test fake of the launcher HTTP API, built from the contracts only: the real
// launcher lives in `scope:launcher`, which the import rules keep out of a
// `scope:platform` library. It checks the secret and the request schemas like
// the launcher does and leaves every answer to the test.

export type Operation = keyof typeof LAUNCHER_ROUTES;

export interface FakeCall {
  readonly operation: Operation;
  readonly method: string;
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
  /** The body checked with the contract schema; `undefined` for routes without a body. */
  readonly body: unknown;
}

export type Handler = (call: FakeCall) => Response | Promise<Response>;

export interface FakeLauncher {
  readonly url: string;
  readonly secret: string;
  /** Calls that passed the secret check, in order. */
  readonly calls: FakeCall[];
  stop(): Promise<void>;
}

const METHODS: Readonly<Record<Operation, 'GET' | 'POST' | 'DELETE'>> = {
  host: 'GET',
  status: 'GET',
  events: 'GET',
  ensure: 'POST',
  recreate: 'POST',
  start: 'POST',
  stop: 'POST',
  remove: 'DELETE',
  exec: 'POST',
  input: 'POST',
  kill: 'POST',
};

const BODY_SCHEMAS: Partial<Record<Operation, z.ZodType>> = {
  ensure: EnsureRequest,
  recreate: EnsureRequest,
  exec: ExecRequest,
  input: ExecInputRequest,
  kill: KillRequest,
};

/** Like the launcher: a larger request body is answered with 413. */
export const MAX_BODY_BYTES = 1024 * 1024;

export const FAKE_SECRET = 'synthetic-launcher-secret-0123456789';

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export function errorResponse(code: LauncherErrorCode, status: number): Response {
  return jsonResponse({ code } satisfies LauncherErrorBody, status);
}

export const noContent = (): Response => new Response(null, { status: 204 });

export interface StreamOptions {
  /** Keeps the connection open after the last chunk, as a running exec does. */
  readonly hold?: boolean;
  /** Breaks the connection after the last chunk instead of ending the body. */
  readonly breakAfter?: boolean;
  /** Holds back the first chunk, and so the headers, until it resolves: a quiet host. */
  readonly firstChunkGate?: Promise<void>;
  /** Runs when the client closes the connection. */
  readonly onCancel?: () => void;
}

/** NDJSON body written chunk by chunk, so a test chooses where lines split. */
export function streamResponse(
  chunks: readonly (string | Uint8Array)[],
  { hold = false, breakAfter = false, firstChunkGate, onCancel }: StreamOptions = {},
): Response {
  const encoder = new TextEncoder();
  let next = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (next === 0) await firstChunkGate;
      await Bun.sleep(1);
      const chunk = chunks[next++];
      if (chunk !== undefined) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      } else if (breakAfter) {
        // Lets the server write the queued chunks before the connection breaks.
        await Bun.sleep(20);
        controller.error(new Error('connection broken'));
      } else if (hold) {
        await new Promise(() => undefined);
      } else {
        controller.close();
      }
    },
    cancel: () => onCancel?.(),
  });
  return new Response(body, { headers: { 'Content-Type': NDJSON_CONTENT_TYPE } });
}

/** One JSON line per value. */
export const lines = (...values: readonly unknown[]): string[] =>
  values.map((value) => `${JSON.stringify(value)}\n`);

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The launcher refuses a name that is not `agent-<id>` or `login-<backend>`, and a bad exec ID. */
function checkedParams(c: Context): Response | undefined {
  const { name, execId } = c.req.param();
  if (name !== undefined && !ContainerName.safeParse(name).success) {
    return errorResponse(LAUNCHER_ERROR.forbiddenContainer, 403);
  }
  if (execId !== undefined && !ExecId.safeParse(execId).success) {
    return errorResponse(LAUNCHER_ERROR.invalidRequest, 400);
  }
  return undefined;
}

async function checkedBody(request: Request, operation: Operation): Promise<Response | unknown> {
  const schema = BODY_SCHEMAS[operation];
  if (schema === undefined) return undefined;
  // Like the launcher: no body reads as `{}`.
  const text = await request.text();
  const parsed = schema.safeParse(text === '' ? {} : parseJson(text));
  return parsed.success ? parsed.data : errorResponse(LAUNCHER_ERROR.invalidRequest, 400);
}

function route(app: Hono, operation: Operation, calls: FakeCall[], handler: Handler | undefined) {
  app.on(METHODS[operation], LAUNCHER_ROUTES[operation], async (c) => {
    const refused = checkedParams(c);
    if (refused !== undefined) return refused;
    const body = await checkedBody(c.req.raw, operation);
    if (body instanceof Response) return body;
    const call: FakeCall = {
      operation,
      method: c.req.method,
      path: c.req.path,
      params: c.req.param(),
      body,
    };
    calls.push(call);
    return handler === undefined ? errorResponse(LAUNCHER_ERROR.dockerFailed, 502) : handler(call);
  });
}

/** Starts the fake on a free port; operations without a handler answer `launcher.docker-failed`. */
export function startFakeLauncher(
  handlers: Partial<Record<Operation, Handler>>,
  secret = FAKE_SECRET,
): FakeLauncher {
  const calls: FakeCall[] = [];
  const app = new Hono();
  app.use(async (c, next) => {
    if (c.req.header(LAUNCHER_AUTH_HEADER) !== `${LAUNCHER_AUTH_SCHEME} ${secret}`) {
      return errorResponse(LAUNCHER_ERROR.unauthorized, 401);
    }
    await next();
    return undefined;
  });
  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => errorResponse(LAUNCHER_ERROR.invalidRequest, 413),
    }),
  );
  for (const operation of Object.keys(METHODS) as Operation[]) {
    route(app, operation, calls, handlers[operation]);
  }
  const server = Bun.serve({ port: 0, idleTimeout: 0, fetch: app.fetch });
  return {
    url: server.url.href,
    secret,
    calls,
    stop: async () => {
      await server.stop(true);
    },
  };
}
