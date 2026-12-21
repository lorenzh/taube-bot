import {
  AGENT_API_BASE_PATH,
  AGENT_API_CLIENT,
  AGENT_API_ERROR,
  AGENT_API_LIMITS,
  AGENT_TOKEN_SCHEME,
  AgentApiErrorBody,
} from '@taube-bot/agent-api/contracts';
import type * as z from 'zod';
import type { Io } from './io';
import { fail, succeed, type Outcome } from './outcome';
import { readCapped } from './read-capped';

export interface ApiRequest {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /** Below `/agent/v1`. */
  readonly path: string;
  readonly query?: Readonly<Record<string, string>>;
  readonly body?: unknown;
}

export interface ApiClient {
  /** Calls the agent API; the answer must match `schema` (spec §4.1). */
  call<Schema extends z.ZodType>(
    request: ApiRequest,
    schema: Schema,
  ): Promise<Outcome<z.output<Schema>>>;
}

/** A token file holds one token and a line break; reading more would only read a wrong file. */
const TOKEN_FILE_READ_BYTES = AGENT_API_LIMITS.tokenMaxLength + 8;

async function readToken(io: Io): Promise<Outcome<string>> {
  const path = io.env[AGENT_API_CLIENT.tokenFileEnv] ?? AGENT_API_CLIENT.tokenFile;
  const token = (await io.readFile(path, TOKEN_FILE_READ_BYTES))?.trim();
  if (token === undefined || token === '' || token.length > AGENT_API_LIMITS.tokenMaxLength) {
    return fail(AGENT_API_ERROR.noToken, `No container token in ${path}.`);
  }
  return succeed(token);
}

function addressOf(io: Io): Outcome<URL> {
  const address = io.env[AGENT_API_CLIENT.addressEnv] ?? AGENT_API_CLIENT.defaultAddress;
  const url = URL.parse(address);
  if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    return fail(
      AGENT_API_ERROR.unreachable,
      `${AGENT_API_CLIENT.addressEnv} is not an http(s) address.`,
    );
  }
  return succeed(url);
}

function urlOf(base: URL, { path, query = {} }: ApiRequest): string {
  const url = new URL(`${AGENT_API_BASE_PATH}${path}`, base);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  return url.href;
}

/** The server's answer as a failure: its `{error, code}`, or a bad response if it has none. */
function failureOf(status: number, text: string): Outcome<never> {
  const parsed = AgentApiErrorBody.safeParse(safeJson(text));
  if (parsed.success) return fail(parsed.data.code, parsed.data.error);
  return fail(AGENT_API_ERROR.badResponse, `The server answered ${status} without an error body.`);
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function send(io: Io, base: URL, token: string, request: ApiRequest) {
  const hasBody = request.body !== undefined;
  const response = await io.fetch(urlOf(base, request), {
    method: request.method,
    headers: {
      authorization: `${AGENT_TOKEN_SCHEME} ${token}`,
      accept: 'application/json',
      ...(hasBody && { 'content-type': 'application/json' }),
    },
    ...(hasBody && { body: JSON.stringify(request.body) }),
    // The token goes to the configured address and nowhere else.
    redirect: 'error',
    signal: AbortSignal.timeout(AGENT_API_CLIENT.timeoutMs),
  });
  const text = await readCapped(response, AGENT_API_CLIENT.responseMaxBytes);
  return text === undefined ? undefined : { response, text };
}

/** `ta`'s calls: the token from its file, the address from `TAUBE_BOT_API`. */
export function createApiClient(io: Io): ApiClient {
  return {
    async call(request, schema) {
      const base = addressOf(io);
      const token = await readToken(io);
      if (!base.ok) return base;
      if (!token.ok) return token;
      try {
        const answer = await send(io, base.value, token.value, request);
        if (answer === undefined)
          return fail(AGENT_API_ERROR.badResponse, 'The answer is too large.');
        if (!answer.response.ok) return failureOf(answer.response.status, answer.text);
        const parsed = schema.safeParse(safeJson(answer.text));
        return parsed.success ? succeed(parsed.data) : fail(AGENT_API_ERROR.badResponse);
      } catch (error) {
        const name = error instanceof Error ? error.name : 'Error';
        return fail(AGENT_API_ERROR.unreachable, `The server did not answer (${name}).`);
      }
    },
  };
}
