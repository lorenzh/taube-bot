import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';

/**
 * Why an answer failed (spec §11.1): the reason and, for the newest failed answer, "Erneut
 * versuchen". When it is unclear whether the agent got the message (`chat.dispatch-uncertain`)
 * the card warns instead; sending again is then the user's call.
 */
@Component({
  selector: 'ta-turn-error',
  imports: [HlmButton, TranslocoPipe, ErrorMessagePipe],
  templateUrl: './turn-error.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TurnError {
  /** The `chat.*` code of the failure; `null` when the message carries none. */
  readonly code = input<string | null>(null);
  readonly canRetry = input(false);
  readonly retry = output();

  protected readonly shown = computed(() => this.code() ?? CHAT_ERROR.turnFailed);
  protected readonly kind = computed(() =>
    this.code() === CHAT_ERROR.dispatchUncertain ? 'uncertain' : 'failed',
  );
}
