import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEllipsis } from '@ng-icons/lucide';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';

@Component({
  selector: 'ta-message-actions',
  imports: [CdkMenu, CdkMenuTrigger, CdkMenuItem, RouterLink, TranslocoPipe, NgIcon, HlmButton],
  providers: [provideIcons({ lucideEllipsis })],
  host: { class: 'flex items-center gap-1 text-muted-foreground text-xs' },
  templateUrl: './message-actions.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessageActions {
  readonly message = input.required<ChatMessage>();
  readonly time = input.required<string>();
}
