import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { SummaryBody } from './summary-body';
import { effortLabel, summaryModel } from './presentation';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { type SessionSummary, SummaryText } from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { injectDisplay, MemoryStatus } from './common';

@Component({
  selector: 'ta-summary-origin',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@let data = row();
    @if (model(); as key) {
      {{ key | transloco }}
    } @else {
      {{ 'memory.model' | transloco }} {{ data.model }} · {{ 'memory.effortLabel' | transloco }}
      @if (effort(); as level) {
        {{ level | transloco }}
      } @else {
        {{ data.effort }}
      }
    }
    · {{ 'memory.version' | transloco }} {{ display.num(data.version) }}`,
})
class SummaryOrigin {
  readonly row = input.required<SessionSummary>();
  protected readonly display = injectDisplay();
  protected readonly model = computed(() => summaryModel(this.row().model));
  protected readonly effort = computed(() => effortLabel(this.row().effort));
}
@Component({
  selector: 'ta-summary-history',
  imports: [TranslocoPipe, HlmButton, SummaryBody, SummaryOrigin],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './summary-history.html',
})
class SummaryHistory {
  protected summaryStatus(status: string) {
    return 'memory.' + (status === 'pending' ? 'processing' : status);
  }

  readonly row = input.required<SessionSummary>();
  readonly versions = input.required<SessionSummary[]>();
  readonly next = input<number | null>(null);
  readonly restored = output<SummaryText>();
  readonly more = output<number>();
  protected readonly display = injectDisplay();
  protected readonly api = inject(MemoryApi);
}
@Component({
  selector: 'ta-session-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SummaryBody,
    SummaryOrigin,
    SummaryHistory,
    HlmButton,
    RouterLink,
    MemoryStatus,
    TranslocoPipe,
  ],
  providers: [MemoryApi],
  templateUrl: './summary.html',
  host: { class: 'block rounded-xl border bg-card p-4 text-sm' },
})
export class Summary {
  protected messageKey(key: string) {
    return 'memory.' + key;
  }
  protected summaryStatus(status: string) {
    return 'memory.' + (status === 'pending' ? 'processing' : status);
  }

  readonly agent = input.required<AgentId>();
  readonly row = input.required<SessionSummary>();
  readonly changed = output();
  protected readonly api = inject(MemoryApi);
  protected readonly display = injectDisplay();
  protected readonly draft = signal<SummaryText | null>(null);
  protected readonly invalid = computed(() => !SummaryText.safeParse(this.draft()).success);
  protected readonly versions = signal<SessionSummary[]>([]);
  protected readonly next = signal<number | null>(null);
  protected readonly fields = [
    { key: 'topic', length: 120, rows: 2 },
    { key: 'short', length: 400, rows: 3 },
    { key: 'full', length: 1200, rows: 8 },
  ] as const;
  protected update(key: 'topic' | 'short' | 'full', value: string) {
    this.draft.update((old) => (old ? { ...old, [key]: value } : null));
  }
  protected async history(offset = 0) {
    const result = await this.api.context({
      action: 'list',
      agentId: this.agent(),
      sessionId: this.row().sessionId,
      offset,
    });
    if (!result?.summaries) return;
    this.versions.update((old) => [...(offset ? old : []), ...(result.summaries ?? [])]);
    this.next.set(result.nextOffset ?? null);
  }
  protected async submit(summary?: SummaryText) {
    const { sessionId, version } = this.row();
    const result = await this.api.context({
      action: summary ? 'edit' : 'retry',
      agentId: this.agent(),
      sessionId,
      version,
      summary,
    });
    if (!result) return;
    this.draft.set(null);
    this.versions.set([]);
    this.next.set(null);
    this.changed.emit();
  }
}
