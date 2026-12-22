import { createConnection, type Socket } from 'node:net';
import * as z from 'zod';
import { BUSY, MANUAL_CONTROL } from '../desktop/desktop.constants';
import { createNulSplitter, nulFrame } from '../desktop/nul-frames';

// CDP over the supervisor's cdp.sock. The relay greets the active client with
// `TaubeLive.ready`; until then another client holds the browser.

const ANSWER_MAX_BYTES = 64 * 1024 * 1024;

export class BrowserError extends Error {
  override readonly name = 'BrowserError';
  constructor(
    readonly code: string,
    message: string = code,
  ) {
    super(message);
  }
}

const Frame = z.looseObject({
  id: z.number().optional(),
  method: z.string().optional(),
  params: z.looseObject({ control: z.boolean().optional() }).optional(),
  result: z.unknown().optional(),
  error: z.object({ message: z.string() }).optional(),
});
type Frame = z.infer<typeof Frame>;

export interface Cdp {
  call(method: string, params?: object, sessionId?: string): Promise<unknown>;
  close(): void;
}

export interface CdpTimeouts {
  readonly readyTimeoutMs: number;
  readonly callTimeoutMs: number;
}

interface Waiter {
  resolve(value: unknown): void;
  reject(error: BrowserError): void;
}

const errorOf = (message: string) =>
  new BrowserError(message === MANUAL_CONTROL ? MANUAL_CONTROL : 'browser.cdp-error', message);

function awaitAnswer(waiting: Map<number, Waiter>, id: number, method: string, timeoutMs: number) {
  return new Promise<unknown>((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new BrowserError('browser.timeout', `${method} got no answer`));
    }, timeoutMs);
    const done = (settle: () => void) => {
      clearTimeout(timer);
      settle();
    };
    waiting.set(id, {
      resolve: (value) => done(() => resolve(value)),
      reject: (error) => done(() => reject(error)),
    });
  });
}

function client(socket: Socket, ready: Waiter, timeouts: CdpTimeouts): Cdp {
  const waiting = new Map<number, Waiter>();
  const split = createNulSplitter(ANSWER_MAX_BYTES);
  let nextId = 1;
  function onFrame(frame: Frame): void {
    if (frame.method === 'TaubeLive.ready') {
      return frame.params?.control
        ? ready.reject(new BrowserError(MANUAL_CONTROL))
        : ready.resolve(undefined);
    }
    const waiter = frame.id === undefined ? undefined : waiting.get(frame.id);
    if (!waiter || frame.id === undefined) return;
    waiting.delete(frame.id);
    if (frame.error) waiter.reject(errorOf(frame.error.message));
    else waiter.resolve(frame.result);
  }
  socket.on('data', (data: Buffer) => {
    for (const text of split(data)) {
      const frame = Frame.safeParse(JSON.parse(text));
      if (frame.success) onFrame(frame.data);
    }
  });
  socket.on('close', () => {
    for (const waiter of [ready, ...waiting.values()])
      waiter.reject(new BrowserError('desktop.closed'));
    waiting.clear();
  });
  return {
    call(method, params = {}, sessionId) {
      const id = nextId++;
      socket.write(
        nulFrame(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })),
      );
      return awaitAnswer(waiting, id, method, timeouts.callTimeoutMs);
    },
    close: () => socket.destroy(),
  };
}

export function connectCdp(path: string, timeouts: CdpTimeouts): Promise<Cdp> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    const fail = (error: BrowserError) => {
      clearTimeout(timer);
      socket.destroy();
      reject(error);
    };
    const timer = setTimeout(() => fail(new BrowserError(BUSY)), timeouts.readyTimeoutMs);
    socket.once('error', () => fail(new BrowserError('desktop.unavailable')));
    const cdp = client(
      socket,
      {
        resolve: () => {
          clearTimeout(timer);
          resolve(cdp);
        },
        reject: fail,
      },
      timeouts,
    );
  });
}
