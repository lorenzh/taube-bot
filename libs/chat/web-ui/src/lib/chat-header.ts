import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronLeft,
  lucideMonitor,
  lucideSettings,
  lucideEllipsisVertical,
  lucideSearch,
  lucideSlidersHorizontal,
  lucideNetwork,
  lucideSquarePen,
  lucideHistory,
  lucideBrain,
  lucideBrainCircuit,
} from '@ng-icons/lucide';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatContainer } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ContainerStatus } from './container-status';

/**
 * The bar of a chat (spec §11.1): back to the list, the agent's name, its status line and a
 * menu for chat actions, search and app settings. Texts: `chat.page.*`.
 */
@Component({
  selector: 'ta-chat-header',
  providers: [
    provideIcons({
      lucideChevronLeft,
      lucideMonitor,
      lucideSettings,
      lucideEllipsisVertical,
      lucideSearch,
      lucideSlidersHorizontal,
      lucideNetwork,
      lucideSquarePen,
      lucideHistory,
      lucideBrain,
      lucideBrainCircuit,
    }),
  ],
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    NgIcon,
    HlmButton,
    RouterLink,
    TranslocoPipe,
    ContainerStatus,
  ],
  templateUrl: './chat-header.html',
  host: {
    class:
      'bg-background sticky top-0 z-10 flex items-center gap-1 border-b px-2 pt-[calc(env(safe-area-inset-top)+0.375rem)] pb-1.5',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatHeader {
  readonly name = input.required<string>();
  /** `null` while the state is not loaded. */
  readonly container = input<ChatContainer | null>(null);
  readonly newSession = output();
  readonly withoutMemory = output();
  readonly history = output();
  readonly live = output();
  protected readonly popup = 'dialog';

  protected readonly initial = computed(() => [...this.name()][0]?.toUpperCase() ?? '?');
}
