import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';

/**
 * The reason an action failed (spec §10.4): a send, a stop, a discard or a retry. An agent that
 * is being deleted is the one failure that stays: the chat takes no more messages then.
 */
@Component({
  selector: 'ta-chat-alert',
  imports: [HlmButton, TranslocoPipe, ErrorMessagePipe],
  templateUrl: './chat-alert.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatAlert {
  /** Error code of the failure. */
  readonly code = input.required<string>();
  readonly dismissed = output();

  protected readonly permanent = computed(() => this.code() === CHAT_ERROR.agentDeleting);
}
