import type { MarkdownRequest, MarkdownResponse } from '@taube-bot/shared/contracts';
import { MarkdownWorker, RENDER_TIMEOUT_MS } from './markdown-worker';
import type { WorkerPort } from './worker-port';

/** A worker that answers only when the test says so. */
class FakePort implements WorkerPort {
  onmessage: WorkerPort['onmessage'] = null;
  onerror: WorkerPort['onerror'] = null;
  onmessageerror: WorkerPort['onmessageerror'] = null;
  readonly requests: MarkdownRequest[] = [];
  terminated = false;

  postMessage(message: MarkdownRequest): void {
    this.requests.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  answer(response: MarkdownResponse): void {
    this.onmessage?.({ data: response });
  }
  answerOk(id: number, ...pieces: string[]): void {
    this.answer({ id, ok: true, pieces });
  }
}

function setup(timeoutMs = RENDER_TIMEOUT_MS) {
  const ports: FakePort[] = [];
  const worker = new MarkdownWorker(() => {
    const port = new FakePort();
    ports.push(port);
    return port;
  }, timeoutMs);
  return { worker, ports };
}

const live = () => new AbortController().signal;

describe('MarkdownWorker', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('§10.4: answers with the pieces the worker returns', async () => {
    const { worker, ports } = setup();

    const result = worker.render('# Hi', live());
    ports[0]?.answerOk(1, '<h1>Hi</h1>');

    expect(ports[0]?.requests).toEqual([{ id: 1, text: '# Hi' }]);
    expect(await result).toEqual(['<h1>Hi</h1>']);
  });

  it('runs one job at a time, so a queued job waits for the one before', async () => {
    const { worker, ports } = setup();

    const first = worker.render('eins', live());
    const second = worker.render('zwei', live());
    expect(ports[0]?.requests).toHaveLength(1);
    ports[0]?.answerOk(1, 'a');
    await first;

    expect(ports[0]?.requests.map((request) => request.text)).toEqual(['eins', 'zwei']);
    ports[0]?.answerOk(2, 'b');
    expect(await second).toEqual(['b']);
  });

  it('§10.4: a job aborted while it waits never reaches the worker', async () => {
    const { worker, ports } = setup();
    const abort = new AbortController();

    const first = worker.render('eins', live());
    const second = worker.render('zwei', abort.signal);
    abort.abort();
    ports[0]?.answerOk(1, 'a');

    expect(await second).toBeNull();
    expect(await first).toEqual(['a']);
    expect(ports[0]?.requests).toHaveLength(1);
  });

  it('answers null at once for a signal that is already aborted', async () => {
    const { worker, ports } = setup();
    const abort = new AbortController();
    abort.abort();

    expect(await worker.render('x', abort.signal)).toBeNull();
    expect(ports).toHaveLength(0);
  });

  it('§10.4: ends the worker of a running job that is aborted, and the next job gets a new one', async () => {
    const { worker, ports } = setup();
    const abort = new AbortController();

    const first = worker.render('lang', abort.signal);
    const second = worker.render('kurz', live());
    abort.abort();

    expect(await first).toBeNull();
    expect(ports[0]?.terminated).toBe(true);
    expect(ports[1]?.requests).toEqual([{ id: 2, text: 'kurz' }]);
    ports[1]?.answerOk(2, 'ok');
    expect(await second).toEqual(['ok']);
  });

  it('§10.4: gives up after the time limit, ends the worker and goes on with the queue', async () => {
    const { worker, ports } = setup(1_000);

    const slow = worker.render('endlos', live());
    const next = worker.render('kurz', live());
    vi.advanceTimersByTime(1_000);

    expect(await slow).toBeNull();
    expect(ports[0]?.terminated).toBe(true);
    ports[1]?.answerOk(2, 'ok');
    expect(await next).toEqual(['ok']);
  });

  it('starts the time limit when a job starts, not when it is asked for', async () => {
    const { worker, ports } = setup(1_000);

    const first = worker.render('eins', live());
    const second = worker.render('zwei', live());
    vi.advanceTimersByTime(900);
    ports[0]?.answerOk(1, 'a');
    await first;
    vi.advanceTimersByTime(900);
    ports[0]?.answerOk(2, 'b');

    expect(await second).toEqual(['b']);
  });

  it('answers null when the worker fails to render or crashes', async () => {
    const { worker, ports } = setup();

    const failed = worker.render('a', live());
    ports[0]?.answer({ id: 1, ok: false });
    expect(await failed).toBeNull();

    const crashed = worker.render('b', live());
    ports[0]?.onerror?.();
    expect(await crashed).toBeNull();
    expect(ports[0]?.terminated).toBe(true);
  });

  it('ignores an answer for a job that is no longer running', async () => {
    const { worker, ports } = setup();
    const abort = new AbortController();

    const old = worker.render('alt', abort.signal);
    abort.abort();
    await old;
    const current = worker.render('neu', live());
    ports[1]?.answerOk(1, 'late answer of the old job');
    ports[1]?.answerOk(2, 'fresh');

    expect(await current).toEqual(['fresh']);
  });

  it('answers null where the browser has no worker or refuses to make one', async () => {
    const none = new MarkdownWorker(() => null);
    const refused = new MarkdownWorker(() => {
      throw new TypeError('Trusted Type violation');
    });

    expect(await none.render('x', live())).toBeNull();
    expect(await refused.render('x', live())).toBeNull();
  });

  it('answers waiting and running jobs null when disposed', async () => {
    const { worker, ports } = setup();

    const running = worker.render('a', live());
    const waiting = worker.render('b', live());
    worker.dispose();

    expect(await running).toBeNull();
    expect(await waiting).toBeNull();
    expect(ports[0]?.terminated).toBe(true);
  });
});
