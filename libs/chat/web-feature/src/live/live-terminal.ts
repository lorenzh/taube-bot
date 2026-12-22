import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChatStore, LiveApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { LiveShell } from './live-shell';
import { nextTab } from './terminal-keys';

@Component({
  selector: 'ta-live-terminal',
  imports: [HlmButton, TranslocoPipe, LiveShell],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './live-terminal.html',
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class LiveTerminal {
  private readonly api = inject(LiveApi);
  private readonly chat = inject(ChatStore);
  private readonly controller = new AbortController();
  protected readonly tabs = signal([1]);
  protected readonly tab = signal<number | null>(1);
  protected readonly next = computed(() => nextTab(this.tabs()));
  protected readonly failed = signal(false);
  protected readonly closing = signal(false);
  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
  }
  protected add() {
    const tab = this.next();
    if (!tab) return;
    this.tabs.update((tabs) => [...tabs, tab]);
    this.tab.set(tab);
  }
  protected async close() {
    const id = this.chat.agent()?.id;
    const tab = this.tab();
    if (!tab || !id) return;
    this.closing.set(true);
    this.failed.set(false);
    try {
      await this.api.close(id, tab, this.controller.signal);
      this.tabs.update((tabs) => tabs.filter((t) => t !== tab));
      this.tab.set(this.tabs()[0] ?? null);
    } catch {
      this.failed.set(true);
    } finally {
      this.closing.set(false);
    }
  }
}
