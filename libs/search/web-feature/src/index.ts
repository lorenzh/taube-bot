import {
  afterNextRender,
  ElementRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, provideTranslocoScope } from '@jsverse/transloco';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { formatDateTime } from '@taube-bot/shared/util';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight } from '@ng-icons/lucide';
import { highlight, previews } from './highlight';
import { injectFormatSettings } from './format-settings';
import { type Observable, type Subscription, timeout } from 'rxjs';

interface Hit {
  id: number;
  agent: string;
  name: string;
  archived: number;
  at: string;
  excerpt: string;
}
interface Conversation {
  target: Hit;
  messages: { id: number; role: string; body: string; at: string }[];
}

const PAGE = 25;
export const canSearch = (text: string) => /[\p{L}\p{N}]/u.test(text) && text.length <= 160;

@Component({
  selector: 'ta-search-text',
  templateUrl: './text.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SearchText {
  readonly parts = input.required<ReturnType<typeof highlight>>();
}

@Component({
  selector: 'ta-search-history',
  imports: [SearchText, HlmButton, RouterLink, TranslocoPipe],
  templateUrl: './history.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block space-y-3' },
})
class History {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() =>
      el.nativeElement.querySelector('[data-match]')?.scrollIntoView({ block: 'center' }),
    );
  }
  readonly value = input.required<Conversation>();
  readonly query = input.required<string>();
  protected readonly lines = computed(() => {
    const { target, messages } = this.value();
    const child = { id: target.id, at: target.at, body: target.excerpt, role: 'child' };
    const rows = target.id < 0 ? [child, ...messages] : messages;
    return rows.map(({ id, at, body, role }) => {
      const selected = id === target.id;
      const parts = selected ? highlight(body, this.query()) : [{ text: body, match: false }];
      return {
        id,
        at,
        selected,
        parts,
        label: role === 'child' ? 'search.child' : role === 'user' ? 'search.user' : null,
      };
    });
  });
  private readonly settings = injectFormatSettings();
  protected date(at: string) {
    return formatDateTime(at, this.settings());
  }
}
@Component({
  selector: 'ta-search-results',
  imports: [NgIcon, SearchText, HlmButton, TranslocoPipe],
  providers: [provideIcons({ lucideChevronRight })],
  host: { class: 'block' },
  templateUrl: './results.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Results {
  readonly rows = input.required<Hit[]>();
  readonly query = input.required<string>();
  protected readonly results = computed(() => previews(this.rows(), this.query()));
  readonly offset = input.required<number>();
  readonly pick = output<Hit>();
  readonly find = output<number>();
  protected readonly more = computed(() => this.rows().length === PAGE);
  protected readonly size = PAGE;
  private readonly settings = injectFormatSettings();
  protected date(at: string) {
    return formatDateTime(at, this.settings());
  }
}
@Component({
  selector: 'ta-search-page',
  imports: [History, Results, HlmInput, HlmButton, TranslocoPipe],
  providers: [
    provideTranslocoScope({
      scope: 'search',
      loader: {
        de: () => import('./de').then((m) => m.de),
        en: () => import('./en').then((m) => m.en),
      },
    }),
  ],
  templateUrl: './search.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage {
  private readonly http = inject(HttpClient);
  private current?: Subscription;
  protected readonly query = signal('');
  protected readonly valid = computed(() => canSearch(this.query()));
  protected readonly results = signal<Hit[] | null>(null);
  protected readonly conversation = signal<Conversation | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly offset = signal(0);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.current?.unsubscribe());
  }
  protected edit(value: string) {
    this.current?.unsubscribe();
    this.query.set(value);
    this.busy.set(false);
    this.failed.set(false);
    this.results.set(null);
  }
  protected find(offset = 0) {
    if (!this.valid()) return;
    const query = this.http.post<Hit[]>('/api/search', { q: this.query(), offset });
    this.load(query, (rows) => {
      this.results.set(rows);
      this.offset.set(offset);
    });
  }
  protected select(hit: Hit) {
    this.load(this.http.get<Conversation>('/api/search/' + hit.id), (data) =>
      this.conversation.set(data),
    );
  }
  private load<T>(request: Observable<T>, accept: (data: T) => void) {
    this.current?.unsubscribe();
    this.busy.set(true);
    this.failed.set(false);
    this.current = request.pipe(timeout(15000)).subscribe({
      next: (data) => {
        this.busy.set(false);
        accept(data);
      },
      error: () => {
        this.busy.set(false);
        this.failed.set(true);
      },
    });
  }
}
