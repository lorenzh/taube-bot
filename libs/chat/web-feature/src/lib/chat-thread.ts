import { ProposalCards } from './proposal-cards';
import { TAUBE_AGENT_ID } from '@taube-bot/agents/contracts';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of, switchMap, startWith } from 'rxjs';
import { ChildView } from './child-view';
import { cardsByMessage } from './child-cards';

import { NgComponentOutlet } from '@angular/common';
import { VAULT_REQUESTS } from './request-cards';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  model,
  input,
  untracked,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatMessage, SendMode } from '@taube-bot/chat/contracts';
import { ChatStore, SubagentApi } from '@taube-bot/chat/web-data-access';
import {
  ChatAlert,
  ChatComposer,
  ChatNotices,
  ChatTimeline,
  WaitingList,
  type ComposerBlock,
} from '@taube-bot/chat/web-ui';
import { formatRelative } from '@taube-bot/shared/util';
import { injectFormatSettings } from './format-settings';
import { injectOnline } from './online';
import { injectScrollToEnd } from './scroll-end';

/**
 * The open chat of a loaded agent (spec §11.1): history, what waits, the state of the
 * container, the failure of the last action and the input. It reads and drives the
 * `ChatStore` that the chat page provides.
 */
@Component({
  selector: 'ta-chat-thread',
  imports: [
    ChildView,

    NgComponentOutlet,
    ChatAlert,
    ChatComposer,
    ChatNotices,
    ChatTimeline,
    TranslocoPipe,
    WaitingList,
  ],
  templateUrl: './chat-thread.html',
  host: { class: 'flex flex-1 flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatThread {
  readonly request = input<string>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly store = inject(ChatStore);
  protected readonly proposals = computed(() =>
    this.store.agent()?.id === TAUBE_AGENT_ID ? ProposalCards : null,
  );
  protected readonly cards = inject(VAULT_REQUESTS, { optional: true });
  protected readonly cardInputs = computed(() => ({ agent: this.store.agent()?.id }));
  protected readonly format = injectFormatSettings();
  private readonly online = injectOnline();
  private readonly end = viewChild<ElementRef<HTMLElement>>('end');

  protected readonly quote = signal<ChatMessage | null>(null);
  readonly draft = model('');
  private readonly api = inject(SubagentApi);
  private readonly window = computed(
    () => ({ id: this.store.agent()?.id, since: this.store.messages()[0]?.createdAt ?? '' }),
    { equal: (a, b) => a.id === b.id && a.since === b.since },
  );
  private readonly rows = toSignal(
    toObservable(this.window).pipe(
      switchMap(({ id, since }) =>
        id && since ? this.api.list(id, 'cards', since).pipe(startWith([])) : of([]),
      ),
    ),
  );
  protected readonly sessionCards = computed(() =>
    cardsByMessage(this.store.messages(), this.rows() ?? []),
  );
  protected readonly mode = signal<SendMode>('continue');
  protected readonly retrying = signal(false);

  protected readonly chat = this.store.chat;
  protected readonly streamed = computed(() => this.store.answer()?.text ?? null);
  protected readonly retryTarget = this.store.retryTarget;
  protected readonly blocked = computed<ComposerBlock | null>(() => {
    if (this.store.deleting()) return 'deleting';
    return this.online() ? null : 'offline';
  });
  protected readonly empty = computed(
    () => this.store.messages().length === 0 && this.store.waiting().length === 0,
  );
  /** The pause choice only counts when it is shown; otherwise the server's default applies. */
  private readonly choosing = computed(
    () => this.chat()?.paused === true && !this.store.startsNewSession(),
  );
  /** Waiting messages the list does not name; one that just started is no longer waiting. */
  protected readonly waitingTotal = computed(() => {
    const chat = this.chat();
    return chat === null
      ? 0
      : chat.waitingTotal - (chat.waiting.length - this.store.waiting().length);
  });
  /** Changes when something new arrives at the end of the chat. */
  private readonly endKey = computed(
    () => `${this.store.messages().at(-1)?.id ?? 0}|${this.store.waiting().length}`,
  );
  protected readonly since = computed(() => {
    const last = this.store.messages().at(-1);
    return last === undefined ? '' : formatRelative(last.createdAt, this.format());
  });

  constructor() {
    const scrollToEnd = injectScrollToEnd();
    this.followRequest();
    // A new message, a waiting entry or the first load: show the end of the chat.
    afterRenderEffect(() => {
      if (this.request()) return;
      this.endKey();
      scrollToEnd(this.end()?.nativeElement, false);
    });
    // The answer grows: follow it only while the reader is near the end.
    afterRenderEffect(() => {
      this.streamed();
      scrollToEnd(this.end()?.nativeElement, true);
    });
  }

  /** An audit can point to an older turn. Fetch each cursor at most once per link. */
  private followRequest() {
    let lastPage = '';
    const fetchNext = (request: string) => {
      const cursor = this.store.nextBefore();
      const page = request + ':' + cursor;
      if (cursor === null || lastPage === page || this.store.loadingOlder()) return;
      lastPage = page;
      untracked(() => void this.store.loadOlder());
    };
    let highlighted: HTMLElement | undefined;
    afterRenderEffect(() => {
      const request = this.request();
      this.store.messages();
      if (request && highlighted?.dataset['turn'] === request && highlighted.isConnected) return;
      highlighted?.removeAttribute('data-audit-target');
      highlighted?.classList.remove('ring-2', 'ring-primary');
      if (!request) return;
      const nodes = this.host.nativeElement.querySelectorAll<HTMLElement>('[data-turn]');
      highlighted = Array.from(nodes).find((node) => node.dataset['turn'] === request);
      if (highlighted) {
        highlighted.dataset['auditTarget'] = '';
        highlighted.classList.add('ring-2', 'ring-primary');
        highlighted.scrollIntoView?.({ block: 'center' });
        return;
      }
      fetchNext(request);
    });
  }

  protected async send(content: string): Promise<void> {
    const quote = this.quote();
    const sent = await this.store.send(
      content,
      this.choosing() ? this.mode() : 'continue',
      quote?.requestId,
    );
    if (sent && quote === this.quote()) this.quote.set(null);
    // Text typed while the message was on its way stays.
    if (sent && this.draft() === content) {
      this.draft.set('');
      this.mode.set('continue');
    }
  }

  protected retryFailed(): void {
    const target = this.retryTarget();
    if (target !== null) void this.store.retryFailed(target);
  }

  protected async retryContainer(): Promise<void> {
    this.retrying.set(true);
    await this.store.retryContainer();
    this.retrying.set(false);
  }
}
