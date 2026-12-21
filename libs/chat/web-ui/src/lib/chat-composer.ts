import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideArrowUp } from '@ng-icons/lucide';
import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { utf8Length } from '@taube-bot/agents/contracts';
import { QUEUE_CONTENT_MAX_BYTES } from '@taube-bot/queue/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';

export type ComposerBlock = 'offline' | 'deleting';

/**
 * The input of the chat (spec §11.1): a text field, send, and "Stopp" while a turn runs. A
 * text over the size the queue takes is refused with a hint, never cut. While the device is
 * offline or the agent is being deleted nothing can be sent. Texts: `chat.composer.*`.
 */
@Component({
  selector: 'ta-chat-composer',
  providers: [provideIcons({ lucideArrowUp })],
  imports: [NgIcon, HlmButton, TranslocoPipe],
  templateUrl: './chat-composer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComposer {
  readonly agentName = input.required<string>();
  /** The text field; the page empties it once the server has taken the message. */
  readonly draft = model('');
  /** A turn of the agent runs: "Stopp" shows. */
  readonly running = input(false);
  readonly sending = input(false);
  readonly blocked = input<ComposerBlock | null>(null);
  readonly send = output<string>();
  readonly stop = output();

  protected readonly blockedKey = computed(() => `chat.composer.${this.blocked()}`);
  protected readonly maxKib = QUEUE_CONTENT_MAX_BYTES / 1024;
  protected readonly tooLong = computed(() => utf8Length(this.draft()) > QUEUE_CONTENT_MAX_BYTES);
  protected readonly canSend = computed(
    () =>
      this.blocked() === null && !this.sending() && !this.tooLong() && this.draft().trim() !== '',
  );

  protected edit(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.canSend()) this.send.emit(this.draft());
  }
}
