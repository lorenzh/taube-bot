import type { MarkdownResponse } from '@taube-bot/shared/contracts';
import type { WorkerFactory, WorkerPort } from './worker-port';

/** A render that takes longer is given up; the text stays plain and the worker starts over. */
export const RENDER_TIMEOUT_MS = 10_000;

interface Job {
  readonly id: number;
  readonly text: string;
  readonly resolve: (pieces: readonly string[] | null) => void;
}

interface Running {
  readonly job: Job;
  readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * The Markdown worker behind a queue of one job at a time: a render that was asked for while
 * another runs waits, so its time limit starts when it starts. An aborted render leaves the
 * queue; one that already runs is cut off by ending the worker, as a worker cannot be asked to
 * stop. A failed or too slow render answers `null`, and the next job gets a new worker.
 */
export class MarkdownWorker {
  readonly #factory: WorkerFactory;
  readonly #timeoutMs: number;
  readonly #queue: Job[] = [];
  #port: WorkerPort | null = null;
  #running: Running | null = null;
  #lastId = 0;

  constructor(factory: WorkerFactory, timeoutMs = RENDER_TIMEOUT_MS) {
    this.#factory = factory;
    this.#timeoutMs = timeoutMs;
  }

  /** The HTML pieces of `text`, or `null` when it could not be rendered or `signal` aborted. */
  render(text: string, signal: AbortSignal): Promise<readonly string[] | null> {
    if (signal.aborted) return Promise.resolve(null);
    return new Promise((resolve) => {
      const job: Job = { id: (this.#lastId += 1), text, resolve };
      signal.addEventListener('abort', () => this.#cancel(job), { once: true });
      this.#queue.push(job);
      this.#startNext();
    });
  }

  /** Ends the worker; waiting and running renders answer `null`. */
  dispose(): void {
    for (const job of this.#queue.splice(0)) job.resolve(null);
    this.#failRunning();
  }

  #startNext(): void {
    if (this.#running !== null) return;
    const job = this.#queue.shift();
    if (job === undefined) return;
    const port = this.#openPort();
    if (port === null) {
      job.resolve(null);
      this.#startNext();
      return;
    }
    const timer = setTimeout(() => this.#failRunning(), this.#timeoutMs);
    this.#running = { job, timer };
    port.postMessage({ id: job.id, text: job.text });
  }

  #openPort(): WorkerPort | null {
    if (this.#port !== null) return this.#port;
    try {
      this.#port = this.#factory();
    } catch {
      // The browser refused the worker (a policy, a missing file): plain text is the fallback.
      return null;
    }
    if (this.#port === null) return null;
    this.#port.onmessage = ({ data }) => this.#answer(data);
    this.#port.onerror = () => this.#failRunning();
    this.#port.onmessageerror = () => this.#failRunning();
    return this.#port;
  }

  #answer(response: MarkdownResponse): void {
    const running = this.#running;
    if (running === null || running.job.id !== response.id) return;
    clearTimeout(running.timer);
    this.#running = null;
    running.job.resolve(response.ok ? response.pieces : null);
    this.#startNext();
  }

  #cancel(job: Job): void {
    const queued = this.#queue.indexOf(job);
    if (queued >= 0) {
      this.#queue.splice(queued, 1);
      job.resolve(null);
    } else if (this.#running?.job === job) {
      this.#failRunning();
    }
  }

  /** Answers the running job `null`, ends the worker that holds it and goes on with the queue. */
  #failRunning(): void {
    const running = this.#running;
    this.#running = null;
    this.#port?.terminate();
    this.#port = null;
    if (running !== null) {
      clearTimeout(running.timer);
      running.job.resolve(null);
    }
    this.#startNext();
  }
}
