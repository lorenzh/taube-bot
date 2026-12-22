import {
  ChangeDetectionStrategy,
  output,
  Component,
  computed,
  inject,
  input,
  signal,
  type OnInit,
} from '@angular/core';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  AgentIdParam,
  RequestIdParam,
  type Inspection,
  type SessionSummary,
  type ContextCommand,
} from '@taube-bot/chat/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { MemoryHeader, MemoryStatus, pageHost, injectDisplay } from './common';
import { provideMemoryTexts } from './texts';
import { exclusion, metadata } from './presentation';
import { Summary } from './summary';

@Component({
  selector: 'ta-context-outcome',
  imports: [RouterLink, ErrorMessagePipe, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './outcome.html',
})
class ContextOutcome {
  readonly inspection = input.required<Inspection>();
  readonly agent = input.required<AgentId>();
  protected readonly status = computed(() => 'memory.' + this.inspection().status);
  protected readonly display = injectDisplay();
}
@Component({
  selector: 'ta-context-label',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@let value = label();
    <span>{{ value.title }}</span>
    @if (value.suffix; as suffix) {
      @if (value.title) {
        ·
      }
      {{ suffix | transloco }}
    }`,
})
class ContextLabel {
  readonly raw = input.required<string>();
  readonly kind = input<string>();
  protected readonly label = computed(() => metadata(this.raw(), this.kind()));
}
@Component({
  selector: 'ta-context-blocks',
  imports: [TranslocoPipe, ContextOutcome, ContextLabel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './context-blocks.html',
})
class ContextBlocks {
  protected readonly excluded = computed(() => this.inspection().excluded.map(exclusion));
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  readonly inspection = input.required<Inspection>();
  readonly agent = input.required<AgentId>();
  protected readonly display = injectDisplay();
}
@Component({
  selector: 'ta-summary-list',
  imports: [TranslocoPipe, Summary, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './summary-list.html',
})
class SummaryList {
  readonly rows = input.required<SessionSummary[]>();
  readonly agent = input.required<AgentId>();
  readonly next = input<number | null>(null);
  readonly sessionId = input<number>();
  readonly reload = output<number>();
  readonly retry = output<number>();
  protected readonly api = inject(MemoryApi);
}
@Component({
  selector: 'ta-context-nav',
  imports: [TranslocoPipe, RouterLink, HlmButton, MemoryHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './context-nav.html',
})
class ContextNav {
  readonly agent = input.required<AgentId>();
  readonly archive = input(false);
  readonly historical = input(false);
  protected readonly titleKey = computed(() => (this.archive() ? 'archiveList' : 'inspector'));
  protected readonly back = computed(
    () => '/agents/' + this.agent() + (this.archive() ? '/memory' : ''),
  );
}
@Component({
  selector: 'ta-context-view',
  imports: [
    HlmButton,
    HlmInput,
    TranslocoPipe,
    ContextNav,
    MemoryStatus,
    ContextBlocks,
    SummaryList,
  ],
  providers: [MemoryApi],
  templateUrl: './inspector.html',
  host: pageHost,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Inspector implements OnInit {
  readonly agent = input.required<AgentId>();
  readonly request = input<string>();
  readonly session = input<string>();
  readonly archive = input(false);
  protected readonly api = inject(MemoryApi);
  protected readonly display = injectDisplay();
  protected readonly inspection = signal<Inspection | null>(null);
  protected readonly rows = signal<SessionSummary[]>([]);
  protected readonly next = signal<number | null>(null);
  protected readonly query = signal('');
  protected readonly sessionId = signal<number | undefined>(undefined);
  protected readonly historical = computed(() => !!(this.request() || this.session()));
  protected readonly unavailable = computed(
    () => this.historical() && !this.api.busy() && !this.api.error() && !this.inspection(),
  );
  ngOnInit() {
    void this.load();
  }
  private command(offset: number, query: string): ContextCommand {
    const agentId = this.agent();
    if (this.archive()) return { action: 'list', agentId, offset, query };
    if (this.request())
      return { action: 'inspect', agentId, requestId: RequestIdParam.parse(this.request()) };
    if (this.session()) return { action: 'inspect', agentId, sessionId: Number(this.session()) };
    return { action: 'preview', agentId, query };
  }
  protected async load(offset = 0, query = this.query()) {
    if (this.request() && !RequestIdParam.safeParse(this.request()).success) {
      this.api.error.set('invalid');
      return;
    }
    const result = await this.api.context(this.command(offset, query));
    if (!result) return;
    this.sessionId.set(result.canSummarize ? result.sessionId : undefined);
    this.query.set(query);
    this.inspection.set(result.inspection ?? null);
    this.rows.update((old) => [...(offset ? old : []), ...(result.summaries ?? [])]);
    this.next.set(result.nextOffset ?? null);
  }
  protected async retry(sessionId: number) {
    const result = await this.api.context({ action: 'retry', agentId: this.agent(), sessionId });
    if (result) await this.load();
  }
}

@Component({
  selector: 'ta-context-page',
  imports: [Inspector, TranslocoPipe],
  providers: [provideMemoryTexts()],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (agent(); as value) {
      @for (key of [value + '?' + request() + '?' + session()]; track key) {
        <ta-context-view
          [agent]="value"
          [request]="request()"
          [session]="session()"
          [archive]="archive()"
        />
      }
    } @else {
      <p role="alert">{{ 'memory.invalid' | transloco }}</p>
    }`,
})
export default class ContextPage {
  readonly id = input.required<string>();
  readonly request = input<string>();
  readonly session = input<string>();
  readonly archive = input(false);
  protected readonly agent = computed(() => AgentIdParam.safeParse(this.id()).data);
}
