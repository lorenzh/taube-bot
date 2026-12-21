import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { WaitingEntry } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import type { RequestId } from '@taube-bot/shared/contracts';

/**
 * The messages that wait for the running turn (spec §2.3, §11.1): the text, "wartet" and
 * "Verwerfen". The server lists the first few; the rest is "+N weitere". Texts: `chat.waiting.*`.
 */
@Component({
  selector: 'ta-waiting-list',
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './waiting-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaitingList {
  readonly entries = input.required<readonly WaitingEntry[]>();
  /** All waiting messages, also those the list does not name. */
  readonly total = input(0);
  readonly discard = output<RequestId>();

  protected readonly more = computed(() => Math.max(0, this.total() - this.entries().length));
}
