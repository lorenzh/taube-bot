import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatMessage } from '@taube-bot/chat/contracts';

/**
 * A prompt of the chat (spec §11.1), right-aligned. One that the user did not type is
 * labelled: "Routine" or "Rückmeldung Sub-Agents". Texts: `chat.kind.*`.
 */
@Component({
  selector: 'ta-user-message',
  imports: [TranslocoPipe],
  templateUrl: './user-message.html',
  host: { class: 'flex flex-col items-end gap-1' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserMessage {
  readonly message = input.required<Pick<ChatMessage, 'text' | 'kind'>>();
  readonly time = input('');

  /** The key of the label; `null` for a message the user typed. */
  protected readonly kindKey = computed(() => {
    const { kind } = this.message();
    return kind === null || kind === 'message' ? null : `chat.kind.${kind}`;
  });
}
