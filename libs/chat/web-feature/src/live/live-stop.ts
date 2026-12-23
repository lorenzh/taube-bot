import { ChangeDetectionStrategy, Component, inject, signal, computed } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePower } from '@ng-icons/lucide';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChatStore } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { LiveStore, type StopTarget } from './live-store';

@Component({
  selector: 'ta-live-stop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgIcon, TranslocoPipe, HlmButton],
  providers: [provideIcons({ lucidePower })],
  templateUrl: './live-stop.html',
})
export class LiveStop {
  protected readonly popup = 'dialog';
  protected readonly errorKey = 'chat.live.stopError.';
  protected readonly live = inject(LiveStore);
  protected readonly chat = inject(ChatStore);
  protected readonly error = signal<string | null>(null);
  private readonly target = signal<StopTarget | null>(null);
  protected readonly waiting = computed(
    () => this.error() === 'changed' && this.target()?.startId === this.live.container()?.startId,
  );
  protected show(dialog: HTMLDialogElement) {
    this.target.set(this.live.container());
    this.error.set(null);
    dialog.showModal();
  }
  protected async confirm() {
    const target = this.target();
    if (!target || this.live.busy() || this.error() === 'changed') return;
    this.error.set(null);
    const result = await this.live.stop(target);
    if (result !== 'stopped' && result !== 'locked') this.error.set(result);
  }
}
