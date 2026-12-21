import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatContainer, SendMode } from '@taube-bot/chat/contracts';
import { ContainerError } from './container-error';
import { PauseChoice } from './pause-choice';
import { StartProgress } from './start-progress';

/**
 * What the chat says below the history (spec §2.1, §9.4, §11.1): the start of the container
 * with its steps, a failed container with "Erneut versuchen", the choice after a pause, or
 * the hint that the next message starts a new session. Texts: `chat.history.nextNew`.
 */
@Component({
  selector: 'ta-chat-notices',
  imports: [ContainerError, PauseChoice, StartProgress, TranslocoPipe],
  templateUrl: './chat-notices.html',
  host: { class: 'flex flex-col gap-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatNotices {
  readonly container = input.required<ChatContainer>();
  readonly setupOutput = input<readonly string[]>([]);
  /** A message waits for the container. */
  readonly hasWaiting = input(false);
  /** After a pause the user picks how it goes on. */
  readonly paused = input(false);
  /** There is no open session: the next message begins one. */
  readonly startsNewSession = input(false);
  readonly since = input('');
  readonly busy = input(false);
  /** The choice after a pause. */
  readonly mode = model<SendMode>('continue');
  readonly retryContainer = output();

  protected readonly starting = computed(() => this.container().state === 'starting');
  protected readonly failed = computed(() => this.container().state === 'error');
  protected readonly choosing = computed(() => this.paused() && !this.startsNewSession());
}
