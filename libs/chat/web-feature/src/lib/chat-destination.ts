import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';

@Component({
  selector: 'ta-chat-destination',
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './chat-destination.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class ChatDestination {
  readonly title = input<string | number | null>();
  readonly withoutMemory = input(false);
  readonly cancelled = output();
  protected readonly destinationLabel = computed(() =>
    this.withoutMemory() ? 'chat.sessions.private' : 'chat.sessions.continuing',
  );
}
