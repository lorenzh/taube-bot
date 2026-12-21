import { Injectable, InjectionToken, inject, type OnDestroy } from '@angular/core';
import type { HtmlPolicy } from '@taube-bot/shared/trusted-types';
import { loadHtmlPolicy } from './html-gate';
import { MarkdownWorker } from './markdown-worker';
import { createMarkdownWorker, type WorkerFactory } from './worker-port';

/** Creates the worker; a test replaces it. */
export const MARKDOWN_WORKER_FACTORY = new InjectionToken<WorkerFactory>(
  'MARKDOWN_WORKER_FACTORY',
  { providedIn: 'root', factory: () => createMarkdownWorker },
);

export interface RenderedMarkdown {
  /** Untrusted HTML pieces; `policy.createHTML` makes each safe to insert. */
  readonly pieces: readonly string[];
  readonly policy: HtmlPolicy;
}

/**
 * Markdown to HTML pieces in the worker, plus the policy that makes them safe. The worker
 * and DOMPurify start with the first answer, not with the app.
 */
@Injectable({ providedIn: 'root' })
export class MarkdownService implements OnDestroy {
  readonly #worker = new MarkdownWorker(inject(MARKDOWN_WORKER_FACTORY));

  /** `null` when the text could not be rendered or `signal` aborted; the caller keeps plain text. */
  async render(text: string, signal: AbortSignal): Promise<RenderedMarkdown | null> {
    const [pieces, policy] = await Promise.all([
      this.#worker.render(text, signal),
      loadHtmlPolicy().catch(() => null),
    ]);
    return pieces === null || policy === null || signal.aborted ? null : { pieces, policy };
  }

  ngOnDestroy(): void {
    this.#worker.dispose();
  }
}
