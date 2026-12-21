import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MARKDOWN_MAX_CHARS } from '@taube-bot/shared/contracts';
import { MarkdownService } from '../client/markdown.service';
import { appendHtml } from '../sanitize/append-html';

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve));

/**
 * Text as Markdown (spec §10.4, §11.1). The plain text shows at once; once the worker has
 * rendered it, the sanitized HTML takes its place, piece by piece so a long answer does not
 * block the page. A text over `MARKDOWN_MAX_CHARS`, or one the worker could not render, stays
 * plain text. A new text, or leaving the page, stops the render in progress.
 */
@Component({
  selector: 'ta-markdown',
  templateUrl: './markdown-view.html',
  styleUrl: './markdown-view.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'ta-markdown block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkdownView {
  readonly text = input.required<string>();

  protected readonly rendered = signal(false);
  readonly #markdown = inject(MarkdownService);
  private readonly target = viewChild.required<ElementRef<HTMLElement>>('target');

  constructor() {
    effect((onCleanup) => {
      const text = this.text();
      const run = new AbortController();
      onCleanup(() => run.abort());
      untracked(() => void this.#show(text, run.signal));
    });
  }

  async #show(text: string, signal: AbortSignal): Promise<void> {
    this.rendered.set(false);
    if (text.length > MARKDOWN_MAX_CHARS) return;
    const result = await this.#markdown.render(text, signal);
    if (result === null) return;
    const target = this.target().nativeElement;
    target.replaceChildren();
    this.rendered.set(true);
    for (const piece of result.pieces) {
      if (signal.aborted) return;
      appendHtml(target, result.policy.createHTML(piece));
      await nextTask();
    }
  }
}
