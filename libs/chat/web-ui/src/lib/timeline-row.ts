import { RouterLink } from '@angular/router';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { MessageBubble } from './message-bubble';
import type { TimelineItem } from './timeline';

/** One row of the history: a day label, the divider of a new session or a message. Texts: `chat.history.newSession`. */
@Component({
  selector: 'ta-timeline-row',
  imports: [RouterLink, HlmButton, MessageBubble, TranslocoPipe],
  templateUrl: './timeline-row.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineRow {
  readonly item = input.required<TimelineItem>();
  readonly canRetry = input(false);
  readonly retry = output();
  readonly reply = output<ChatMessage>();
}
