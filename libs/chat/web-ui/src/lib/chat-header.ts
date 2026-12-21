import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideSettings, lucideEllipsisVertical } from '@ng-icons/lucide';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatContainer } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ContainerStatus } from './container-status';

/**
 * The bar of a chat (spec §11.1): back to the list, the agent's name, its status line and a
 * small menu with "Neue Session". Texts: `chat.page.*`.
 */
@Component({
  selector: 'ta-chat-header',
  providers: [provideIcons({ lucideChevronLeft, lucideSettings, lucideEllipsisVertical })],
  imports: [NgIcon, HlmButton, RouterLink, TranslocoPipe, ContainerStatus],
  templateUrl: './chat-header.html',
  host: { class: 'flex flex-wrap items-center gap-2 border-b px-2 py-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatHeader {
  readonly name = input.required<string>();
  /** `null` while the state is not loaded. */
  readonly container = input<ChatContainer | null>(null);
  readonly newSession = output();

  protected readonly menuOpen = signal(false);
  protected readonly initial = computed(() => [...this.name()][0]?.toUpperCase() ?? '?');

  protected startNewSession(): void {
    this.menuOpen.set(false);
    this.newSession.emit();
  }
}
