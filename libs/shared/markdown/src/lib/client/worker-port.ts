import type {
  MarkdownRequest,
  MarkdownResponse,
} from '@taube-bot/shared/contracts/markdown-worker';

/** What the client needs of a worker; a test passes a fake that renders in the same thread. */
export interface WorkerPort {
  onmessage: ((event: { readonly data: MarkdownResponse }) => void) | null;
  onerror: (() => void) | null;
  onmessageerror: (() => void) | null;
  postMessage(message: MarkdownRequest): void;
  terminate(): void;
}

export type WorkerFactory = () => WorkerPort | null;

/**
 * The worker of this app, or `null` where the browser has none. Under Trusted Types the browser
 * takes its address through the `default` policy of `installDefaultPolicy`, which the app
 * installs at start: the Angular builder only rewrites this exact form, so no policy call fits
 * around the address.
 */
export function createMarkdownWorker(): WorkerPort | null {
  if (typeof Worker === 'undefined') return null;
  return new Worker(new URL('../worker/markdown.worker', import.meta.url), {
    type: 'module',
  }) as unknown as WorkerPort;
}
