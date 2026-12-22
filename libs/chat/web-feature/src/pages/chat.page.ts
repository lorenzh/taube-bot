import { LiveStore } from '../live/live-store';
import { LivePanelHost } from '../live/live-panel';
import { SessionDrafts } from '../lib/session-drafts';
import { SessionPanel } from '../lib/session-panel';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { ChildPanel } from '../lib/child-panel';

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { AgentIdParam, CHAT_ERROR, type ChatSessionId } from '@taube-bot/chat/contracts';
import { ChatStore } from '@taube-bot/chat/web-data-access';
import { ChatHeader } from '@taube-bot/chat/web-ui';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { provideChatTexts } from '../i18n/chat-texts';
import { ChatThread } from '../lib/chat-thread';

/**
 * The chat with one agent (spec §11.1). The route parameter `:id` picks the agent; a new one
 * opens a clean store, so nothing of the chat before shows. The realtime stream is followed
 * while the page lives.
 */
@Component({
  selector: 'ta-chat-page',
  imports: [
    LivePanelHost,
    SessionPanel,
    ChildPanel,
    ChatHeader,
    ChatThread,
    ErrorMessagePipe,
    HlmButton,
    TranslocoPipe,
  ],
  providers: [provideChatTexts(), ChatStore, LiveStore],
  templateUrl: './chat.page.html',
  host: { class: 'flex min-h-dvh flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatPage {
  protected readonly live = inject(LiveStore);
  /** Route parameter `:id`. */
  readonly id = input.required<string>();
  readonly request = input<string>();

  private readonly router = inject(Router);
  private readonly params = toSignal(inject(ActivatedRoute).queryParamMap);
  protected readonly target = computed(() => {
    const params = this.params();
    const message = params?.get('messageId');
    const session = params?.get('session');
    if (message) return 'messageId:' + message;
    if (session) return 'session:' + session;
    return this.request() ? 'turn:' + this.request() : null;
  });
  protected jump(session: ChatSessionId) {
    void this.router.navigate([], { queryParams: { session } });
  }
  protected readonly child = computed(() => this.params()?.get('subagent'));
  protected readonly showChildren = computed(() => this.child() || this.params()?.has('subagents'));
  protected readonly drafts = new SessionDrafts();
  protected readonly draft = signal('');
  protected readonly store = inject(ChatStore);
  protected readonly name = computed(() => this.store.agent()?.name ?? this.id());
  protected readonly container = computed(() => this.store.chat()?.container ?? null);

  constructor() {
    this.store.listen();
    effect(() => {
      const id = this.id();

      this.live.reset();
      this.drafts.clear();
      this.draft.set('');
      untracked(() => void this.open(id));
    });
  }

  protected async fresh(withoutMemory = false) {
    const previous = this.store.selectedSessionId();
    if (await this.store.startNewSession(withoutMemory)) this.switched(previous);
  }
  protected switched(previous: ChatSessionId | null) {
    this.draft.set(this.drafts.switchTo(previous, this.store.selectedSessionId(), this.draft()));
    this.clearTarget();
  }
  protected clearTarget() {
    if (this.target())
      void this.router.navigate([], {
        queryParams: { request: null, messageId: null, session: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
  }
  protected reload(): Promise<void> {
    return this.open(this.id());
  }

  private async open(id: string): Promise<void> {
    const agentId = AgentIdParam.safeParse(id);
    if (agentId.success) await this.store.open(agentId.data);
    else this.store.fail(CHAT_ERROR.agentNotFound);
  }
}
