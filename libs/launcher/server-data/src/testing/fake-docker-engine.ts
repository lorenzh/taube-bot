import type { Socket } from 'bun';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseHttpHead } from '../exec/http-head';

// A stand-in for the Docker Engine API on a temporary unix socket, for tests
// without a Docker daemon. It records every request and answers from canned
// replies: JSON, a stream of JSON lines (events) or a hijacked exec stream.

export interface RecordedRequest {
  readonly method: string;
  /** Path without the API version and without the query. */
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: unknown;
  /** Bytes the client wrote on a hijacked connection, as text. */
  stdin: string;
  /** Whether the client sent end-of-file on a hijacked connection. */
  stdinClosed: boolean;
}

export type FakeReply =
  | { readonly status: number; readonly json?: unknown }
  | { readonly status: number; readonly lines: readonly unknown[] }
  | { readonly hijack: Uint8Array; readonly waitForStdinEnd?: boolean }
  /** Reads the request and never answers. */
  | { readonly silent: true };

/** Replies by `METHOD /path`, e.g. `GET /info`; unknown routes answer 404. */
export type FakeRoutes = Readonly<
  Record<string, FakeReply | ((request: RecordedRequest) => FakeReply)>
>;

export interface FakeDockerEngine {
  readonly socketPath: string;
  readonly requests: RecordedRequest[];
  stop(): void;
}

interface Connection {
  received: Uint8Array;
  hijacked: RecordedRequest | undefined;
  closeOnStdinEnd: boolean;
}

const STATUS_TEXT: Readonly<Record<number, string>> = {
  200: 'OK',
  201: 'Created',
  204: 'No Content',
};

function head(status: number, headers: readonly string[]): string {
  return [`HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? 'Error'}`, ...headers, '', ''].join('\r\n');
}

function parseRequest(bytes: Uint8Array): RecordedRequest | undefined {
  const parsed = parseHttpHead(bytes);
  if (parsed === undefined) return undefined;
  const text = new TextDecoder('latin1').decode(
    bytes.subarray(0, bytes.length - parsed.rest.length),
  );
  const length = Number(/content-length: (\d+)/i.exec(text)?.[1] ?? 0);
  if (parsed.rest.length < length) return undefined;
  const [method = '', target = ''] = text.split(' ');
  const url = new URL(target, 'http://docker');
  const body = new TextDecoder().decode(parsed.rest.subarray(0, length));
  return {
    method,
    path: url.pathname.replace(/^\/v\d+\.\d+/, ''),
    query: url.searchParams,
    body: body === '' ? undefined : JSON.parse(body),
    stdin: '',
    stdinClosed: false,
  };
}

function reply(socket: Socket<Connection>, request: RecordedRequest, answer: FakeReply): void {
  if ('silent' in answer) return;
  if ('hijack' in answer) {
    socket.data.hijacked = request;
    socket.data.closeOnStdinEnd = answer.waitForStdinEnd === true;
    socket.write(head(101, ['Connection: Upgrade', 'Upgrade: tcp']));
    socket.write(answer.hijack);
    if (!socket.data.closeOnStdinEnd) socket.end();
    return;
  }
  const body =
    'lines' in answer
      ? answer.lines.map((line) => `${JSON.stringify(line)}\n`).join('')
      : JSON.stringify(answer.json ?? {});
  const headers = ['Content-Type: application/json', 'Connection: close'];
  socket.write(head(answer.status, [...headers, `Content-Length: ${Buffer.byteLength(body)}`]));
  socket.end(body);
}

function handlers(answer: (request: RecordedRequest) => FakeReply, requests: RecordedRequest[]) {
  return {
    open(socket: Socket<Connection>) {
      socket.data = { received: new Uint8Array(0), hijacked: undefined, closeOnStdinEnd: false };
    },
    data(socket: Socket<Connection>, bytes: Uint8Array) {
      const { hijacked } = socket.data;
      if (hijacked !== undefined) {
        hijacked.stdin += new TextDecoder().decode(bytes);
        return;
      }
      socket.data.received = Buffer.concat([socket.data.received, bytes]);
      const request = parseRequest(socket.data.received);
      if (request === undefined) return;
      requests.push(request);
      reply(socket, request, answer(request));
    },
    end(socket: Socket<Connection>) {
      const { hijacked, closeOnStdinEnd } = socket.data;
      if (hijacked !== undefined) hijacked.stdinClosed = true;
      if (closeOnStdinEnd) socket.end();
    },
  };
}

export function startFakeDockerEngine(routes: FakeRoutes): FakeDockerEngine {
  const directory = mkdtempSync(join(tmpdir(), 'fake-docker-'));
  const socketPath = join(directory, 'docker.sock');
  const requests: RecordedRequest[] = [];
  const answer = (request: RecordedRequest): FakeReply => {
    const route = routes[`${request.method} ${request.path}`];
    if (route === undefined) return { status: 404, json: { message: 'no such route' } };
    return typeof route === 'function' ? route(request) : route;
  };
  const listener = Bun.listen<Connection>({ unix: socketPath, socket: handlers(answer, requests) });
  return {
    socketPath,
    requests,
    stop() {
      listener.stop(true);
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

/** One frame of Docker's multiplexed stream: 1 is stdout, 2 stderr. */
export function muxFrame(stream: 1 | 2, text: string): Uint8Array {
  const payload = new TextEncoder().encode(text);
  const frame = new Uint8Array(8 + payload.length);
  frame[0] = stream;
  new DataView(frame.buffer).setUint32(4, payload.length);
  frame.set(payload, 8);
  return frame;
}
