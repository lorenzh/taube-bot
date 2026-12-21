// A fake process for the specs of `ta`: the answers of the server, the token file, the output.
import { AGENT_API_CLIENT } from '@taube-bot/agent-api/contracts';
import type { Io } from './io';

export const TOKEN = 'T0ken-of_research';
export const ADDRESS = 'http://server.test:8081';

export interface SeenRequest {
  readonly url: URL;
  readonly method: string;
  readonly headers: Headers;
  readonly body: unknown;
  readonly redirect: RequestInit['redirect'];
  readonly signal: AbortSignal | undefined;
}

export type Answer = (request: SeenRequest) => Response | Promise<Response>;

export interface TestIo {
  readonly io: Io;
  readonly requests: SeenRequest[];
  readonly printed: string[];
  /** What a started program wrote, per stream. */
  readonly written: { stdout: string; stderr: string };
  /** Sends SIGINT to the fake process. */
  interrupt(): void;
}

export const json = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

/** `files` maps a path to its content; the token file is there unless the spec removes it. */
export function createTestIo(
  answer: Answer,
  { env = {}, files }: { env?: Record<string, string>; files?: Record<string, string> } = {},
): TestIo {
  const requests: SeenRequest[] = [];
  const printed: string[] = [];
  const written = { stdout: '', stderr: '' };
  const listeners = new Set<() => void>();
  const known = files ?? { [AGENT_API_CLIENT.tokenFile]: `${TOKEN}\n` };
  const io: Io = {
    env: { [AGENT_API_CLIENT.addressEnv]: ADDRESS, ...env },
    readFile: async (path, maxBytes) => known[path]?.slice(0, maxBytes),
    print: (text) => void printed.push(text),
    write: (stream, text) => void (written[stream] += text),
    cwd: () => '/workspace',
    onInterrupt: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async fetch(url, init) {
      const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      const request = {
        url: new URL(url),
        method: init.method ?? 'GET',
        headers: new Headers(init.headers),
        body,
        redirect: init.redirect,
        signal: init.signal ?? undefined,
      };
      requests.push(request);
      return answer(request);
    },
  };
  const interrupt = () => {
    for (const listener of listeners) listener();
  };
  return { io, requests, printed, written, interrupt };
}
