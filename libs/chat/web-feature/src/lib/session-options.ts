import { formatNumber } from '@taube-bot/shared/util';
import { injectFormatSettings } from './format-settings';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { type ChatSessionSummary, SESSION_TITLE_MAX } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';

@Component({
  selector: 'ta-session-options',
  imports: [HlmButton, HlmInput, TranslocoPipe],
  templateUrl: './session-options.html',
  host: { class: 'block rounded-xl border p-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionOptions {
  readonly row = input.required<ChatSessionSummary>();
  readonly busy = input(false);
  readonly edited = output<{ title: string | null; keep: boolean }>();
  private readonly format = injectFormatSettings();
  protected readonly counts = computed(() => ({
    sections: formatNumber(this.row().sectionCount ?? 1, this.format()),
    messages: formatNumber(this.row().messageCount, this.format()),
  }));
  protected readonly memories = computed(() =>
    this.row().memoryCount ? formatNumber(this.row().memoryCount ?? 0, this.format()) : null,
  );
  protected readonly keep = signal(false);
  readonly cancelled = output();
  protected readonly mode = signal<'rename' | 'delete' | 'options'>('options');
  protected readonly draft = signal('');
  protected readonly max = SESSION_TITLE_MAX;
  protected readonly title = computed(() => this.draft().trim());
  protected readonly invalid = computed(
    () => !this.title() || this.title().length > this.max || this.busy(),
  );
  protected rename() {
    this.draft.set(this.row().title);
    this.mode.set('rename');
  }
  protected submit(event: Event) {
    event.preventDefault();
    if (!this.invalid()) this.edited.emit({ title: this.title(), keep: false });
  }
}
