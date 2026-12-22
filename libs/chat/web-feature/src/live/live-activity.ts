import { HlmButton } from '@taube-bot/shared/helm/button';
import { isBrowserTool } from './live-state';
import { effect, computed, Component, ChangeDetectionStrategy, inject, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChatStore } from '@taube-bot/chat/web-data-access';
import { formatTime } from '@taube-bot/shared/util';
import { injectFormatSettings } from '../lib/format-settings';
import { LiveStore } from './live-store';

@Component({
  selector: 'ta-live-activity',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe],
  templateUrl: './live-activity.html',
  host: { class: 'block space-y-3 p-3 text-sm' },
})
export class LiveActivity {
  constructor() {
    effect((cleanup) => {
      if (this.compact()) return;
      const update = () => this.live.watchActivity(!document.hidden);
      update();
      document.addEventListener('visibilitychange', update);
      cleanup(() => {
        document.removeEventListener('visibilitychange', update);
        this.live.watchActivity(false);
      });
    });
  }
  readonly compact = input(false);
  protected readonly tools = computed(() =>
    this.compact() ? this.live.summary()?.tools : this.live.activity()?.tools,
  );
  protected readonly live = inject(LiveStore);
  protected readonly chat = inject(ChatStore);
  protected readonly format = injectFormatSettings();
  protected readonly time = formatTime;
}

@Component({
  selector: 'ta-live-card',
  imports: [HlmButton, LiveActivity, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './live-card.html',
})
export class LiveCard {
  readonly message = input.required<{ requestId: string; role: string }>();
  protected readonly live = inject(LiveStore);
  protected readonly store = inject(ChatStore);
  protected readonly count = computed(() => this.live.summary()?.tools.length ?? 0);
  protected readonly browser = computed(() => this.live.summary()?.tools.some(isBrowserTool));
  protected readonly shown = computed(
    () =>
      this.message().role === 'user' &&
      this.live.summary()?.requestId === this.message().requestId &&
      this.count() > 0,
  );
}
