import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis } from '@ng-icons/lucide';
import type { ChatSessionSummary, ChatSessionId } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import type { Group } from './session-groups';
import { SessionOptions } from './session-options';

@Component({
  selector: 'ta-session-group',
  imports: [HlmButton, TranslocoPipe, NgIcon, SessionOptions],
  providers: [provideIcons({ lucideEllipsis })],
  templateUrl: './session-group.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGroup {
  readonly group = input.required<Group>();
  readonly selected = input.required<ChatSessionId | null>();
  readonly blocked = input(false);
  readonly options = model<ChatSessionSummary | null>(null);
  readonly jumped = output<ChatSessionId>();
  readonly picked = output<ChatSessionSummary>();
  readonly edit = output<{ row: ChatSessionSummary; title: string | null; keep: boolean }>();
  protected readonly label = computed(() => 'chat.sessions.' + this.group().relative);
}
