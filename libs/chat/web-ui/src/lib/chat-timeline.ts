import { NgTemplateOutlet } from '@angular/common';
import type { TemplateRef } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatMessage, ChatMessageId } from '@taube-bot/chat/contracts';
import type { FormatSettings } from '@taube-bot/shared/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { timelineOf } from './timeline';
import { TimelineRow } from './timeline-row';

/**
 * The history of the chat (spec §9.4, §11.1): day labels, a divider where a new session
 * begins, the messages, and the answer that is still streaming in. Older pages load on
 * request. Texts: `chat.history.*`.
 */
@Component({
  selector: 'ta-chat-timeline',
  imports: [NgTemplateOutlet, HlmButton, TimelineRow, TranslocoPipe],
  templateUrl: './chat-timeline.html',
  // A log that the screen reader announces politely: new messages, not the whole history.
  host: { class: 'flex min-w-0 flex-col gap-3', role: 'log', 'aria-live': 'polite' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTimeline {
  readonly cards = input<TemplateRef<{ $implicit: ChatMessage }> | null>(null);
  readonly messages = input.required<readonly ChatMessage[]>();
  readonly format = input.required<FormatSettings>();
  /** The text of the answer that streams in; `null` when none does. */
  readonly streamed = input<string | null>(null);
  /** The failed answer "Erneut versuchen" is offered for. */
  readonly retryId = input<ChatMessageId | null>(null);
  readonly hasOlder = input(false);
  readonly loadingOlder = input(false);
  readonly loadOlder = output();
  readonly retry = output();
  readonly reply = output<ChatMessage>();

  protected readonly items = computed(() => timelineOf(this.messages(), this.format()));
}
