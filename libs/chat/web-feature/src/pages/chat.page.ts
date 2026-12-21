import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { AgentIdParam, CHAT_ERROR } from '@taube-bot/chat/contracts';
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
  imports: [ChatHeader, ChatThread, ErrorMessagePipe, HlmButton, TranslocoPipe],
  providers: [provideChatTexts(), ChatStore],
  templateUrl: './chat.page.html',
  host: { class: 'flex min-h-[calc(100dvh-3.5rem)] flex-col' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ChatPage {
  /** Route parameter `:id`. */
  readonly id = input.required<string>();
  readonly request = input<string>();

  protected readonly store = inject(ChatStore);
  protected readonly name = computed(() => this.store.agent()?.name ?? this.id());
  protected readonly container = computed(() => this.store.chat()?.container ?? null);

  constructor() {
    this.store.listen();
    effect(() => {
      const id = this.id();
      untracked(() => void this.open(id));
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
