import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatContainer } from '@taube-bot/chat/contracts';
import { ContainerError } from './container-error';
import { StartProgress } from './start-progress';

/**
 * What the chat says below the history (spec §2.1, §9.4, §11.1): the start of the container
 * with its steps, a failed container with "Erneut versuchen", or
 * the hint that the next message starts a new session. Texts: `chat.history.newSession`.
 */
@Component({
  selector: 'ta-chat-notices',
  imports: [ContainerError, StartProgress, TranslocoPipe],
  templateUrl: './chat-notices.html',
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatNotices {
  readonly container = input.required<ChatContainer>();
  readonly setupOutput = input<readonly string[]>([]);
  /** A message waits for the container. */
  readonly hasWaiting = input(false);
  /** There is no open session: the next message begins one. */
  readonly startsNewSession = input(false);
  readonly empty = input(false);
  readonly busy = input(false);
  readonly retryContainer = output();

  protected readonly starting = computed(() => this.container().state === 'starting');
  protected readonly failed = computed(() => this.container().state === 'error');
}
