import { LiveStop } from './live-stop';
import { LiveDivider } from './live-divider';
import { input, Component, ChangeDetectionStrategy, inject, signal, computed } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideX,
  lucideMaximize2,
  lucideMinimize2,
  lucideActivity,
  lucideFolder,
  lucideMonitor,
  lucideTerminal,
} from '@ng-icons/lucide';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ChatStore } from '@taube-bot/chat/web-data-access';
import { LiveStore } from './live-store';
import { LiveFiles } from './live-files';
import { LiveDesktop } from './live-desktop';
import { LiveTerminal } from './live-terminal';
import { LiveActivity } from './live-activity';

@Component({
  selector: 'ta-live-content',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LiveFiles, LiveDesktop, LiveTerminal, LiveActivity],
  templateUrl: './live-content.html',
  host: { class: 'flex min-h-0 flex-1 flex-col overflow-auto' },
})
class LiveContent {
  readonly active = input.required<string>();
}
const tabs = [
  { id: 'activity', icon: 'lucideActivity' },
  { id: 'terminal', icon: 'lucideTerminal' },
  { id: 'desktop', icon: 'lucideMonitor' },
  { id: 'files', icon: 'lucideFolder' },
] as const;
@Component({
  selector: 'ta-live-access',
  imports: [TranslocoPipe, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './live-access.html',
})
class LiveAccess {
  protected readonly live = inject(LiveStore);
  protected readonly label = 'chat.live.';
  protected readonly action = 'chat.live.action.';
}
@Component({
  selector: 'ta-live-workspace',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LiveStop, LiveDivider, LiveAccess, HlmButton, TranslocoPipe, NgIcon, LiveContent],
  providers: [
    provideIcons({
      lucideX,
      lucideMaximize2,
      lucideMinimize2,
      lucideActivity,
      lucideFolder,
      lucideMonitor,
      lucideTerminal,
    }),
  ],
  templateUrl: './live-panel.html',
  host: {
    'data-testid': 'live-panel',
    '[style.--workspace-width]': "(100-live.width())+'%'",
    class:
      'fixed inset-y-0 right-0 z-30 flex w-full flex-col border-l bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
    '[class]': "live.expanded()?'':'lg:w-[var(--workspace-width)]'",
  },
})
export class LivePanel {
  protected readonly label = 'chat.live.';
  protected readonly live = inject(LiveStore);
  protected readonly chat = inject(ChatStore);
  protected readonly canStop = computed(
    () =>
      this.live.phase() === 'ready' &&
      !!this.live.container() &&
      this.live.container()?.id === this.chat.agent()?.id,
  );
  protected readonly selected = signal<string>('activity');
  protected readonly available = computed(() =>
    tabs.filter(({ id }) => id === 'activity' || id === 'files' || this.live.settings()?.[id]),
  );
  protected readonly active = computed(() =>
    this.available().some((t) => t.id === this.selected()) ? this.selected() : 'activity',
  );
}
@Component({
  selector: 'ta-live-panel',
  imports: [LivePanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '@if(live.open()){<ta-live-workspace/>}',
})
export class LivePanelHost {
  protected readonly live = inject(LiveStore);
}
