import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { AgentAnswer } from './agent-answer';
import { MessageActions } from './message-actions';
import { UserMessage } from './user-message';

/**
 * One message of the chat (spec §9.4, §11.1): a prompt, an answer or a notice. An answer is
 * shown as Markdown, a prompt and a notice as plain text. A notice says what happened through its code.
 */
@Component({
  selector: 'ta-chat-message',
  imports: [MessageActions, TranslocoPipe, ErrorMessagePipe, AgentAnswer, UserMessage],
  templateUrl: './message-bubble.html',
  host: { '[attr.data-role]': 'message().role', 'data-testid': 'message' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageBubble {
  readonly message = input.required<ChatMessage>();
  readonly time = input('');
  /** "Erneut versuchen" is offered: this is the newest answer and it failed. */
  readonly canRetry = input(false);
  readonly retry = output();
}
