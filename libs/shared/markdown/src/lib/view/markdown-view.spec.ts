import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MARKDOWN_MAX_CHARS, MARKDOWN_PIECE_CHARS } from '@taube-bot/shared/contracts';
import { MARKDOWN_WORKER_FACTORY } from '../client/markdown.service';
import type { WorkerPort } from '../client/worker-port';
import { renderPieces } from '../render/render-pieces';
import { MarkdownView } from './markdown-view';

/** The worker's job in the same thread: what the real worker answers, without a worker. */
class SyncPort implements WorkerPort {
  onmessage: WorkerPort['onmessage'] = null;
  onerror: WorkerPort['onerror'] = null;
  onmessageerror: WorkerPort['onmessageerror'] = null;
  static failing = false;
  static requested = 0;

  postMessage({ id, text }: { id: number; text: string }): void {
    SyncPort.requested += 1;
    const response = SyncPort.failing
      ? ({ id, ok: false } as const)
      : ({ id, ok: true, pieces: renderPieces(text) } as const);
    queueMicrotask(() => this.onmessage?.({ data: response }));
  }
  terminate(): void {
    // The fake has no thread to end.
  }
}

@Component({ imports: [MarkdownView], template: `<ta-markdown [text]="text()" />` })
class Host {
  readonly text = signal('');
}

function mount(text: string) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.text.set(text);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    root,
    body: () => root.querySelector<HTMLElement>('[data-testid="markdown-body"]'),
    plain: () => root.querySelector('[data-testid="markdown-plain"]'),
  };
}

beforeEach(() => {
  SyncPort.failing = false;
  SyncPort.requested = 0;
  TestBed.configureTestingModule({
    providers: [{ provide: MARKDOWN_WORKER_FACTORY, useValue: () => new SyncPort() }],
  });
});

describe('MarkdownView', () => {
  it('§10.4: shows the plain text first and the rendered Markdown once the worker answered', async () => {
    const view = mount('# Titel\n\nein **Text**');

    expect(view.plain()?.textContent).toBe('# Titel\n\nein **Text**');
    await vi.waitFor(() => expect(view.body()?.querySelector('h1')?.textContent).toBe('Titel'));
    view.fixture.detectChanges();
    expect(view.body()?.querySelector('strong')?.textContent).toBe('Text');
    expect(view.plain()).toBeNull();
  });

  it('§10.4: renders a malicious answer into inert markup', async () => {
    const hostile = [
      '<script>window.pwned = 1</script>',
      '',
      '<img src=x onerror="window.pwned = 1">',
      '',
      '<svg onload="window.pwned = 1"><circle r="5"/></svg>',
      '',
      '[klick](javascript:window.pwned=1) [sicher](https://example.org/x)',
      '',
      '![bild](https://tracker.example/pixel.png)',
    ].join('\n');

    const view = mount(hostile);
    await vi.waitFor(() => expect(view.body()?.querySelector('a')).not.toBeNull());

    const body = view.body() as HTMLElement;
    expect(body.querySelector('script, img, svg, iframe, form, input')).toBeNull();
    for (const element of Array.from(body.querySelectorAll('*'))) {
      const handlers = element.getAttributeNames().filter((name) => name.startsWith('on'));
      expect(handlers).toEqual([]);
    }
    const links = Array.from(body.querySelectorAll('a'));
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://example.org/x',
      'https://tracker.example/pixel.png',
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(body.textContent).toContain('<script>window.pwned = 1</script>');
    expect((window as unknown as { pwned?: number }).pwned).toBeUndefined();
  });

  it('§10.4: keeps a text over the limit as plain text and does not ask the worker', async () => {
    const view = mount('x'.repeat(MARKDOWN_MAX_CHARS + 1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    view.fixture.detectChanges();

    expect(SyncPort.requested).toBe(0);
    expect(view.plain()).not.toBeNull();
  });

  it('keeps the plain text when the worker cannot render it', async () => {
    SyncPort.failing = true;

    const view = mount('# Titel');
    await vi.waitFor(() => expect(SyncPort.requested).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    view.fixture.detectChanges();

    expect(view.plain()?.textContent).toBe('# Titel');
    expect(view.body()?.hidden).toBe(true);
  });

  it('replaces the rendered text when the text changes', async () => {
    const view = mount('erster Text');
    await vi.waitFor(() => expect(view.body()?.textContent?.trim()).toBe('erster Text'));

    view.fixture.componentInstance.text.set('zweiter Text');
    view.fixture.detectChanges();
    await vi.waitFor(() => expect(view.body()?.textContent?.trim()).toBe('zweiter Text'));
  });

  it('§10.4: stops inserting pieces once the page leaves', async () => {
    const block = `${'Wort '.repeat(100)}\n\n`;
    const view = mount(block.repeat(Math.ceil((MARKDOWN_PIECE_CHARS * 6) / block.length)));
    await vi.waitFor(() => expect(view.body()?.children.length).toBeGreaterThan(0));
    const body = view.body() as HTMLElement;

    view.fixture.destroy();
    const seen = body.children.length;
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(body.children.length).toBe(seen);
  });
});
