import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatMessage } from '@taube-bot/chat/contracts';
import { MarkdownView } from '@taube-bot/shared/markdown';
import { ToolCalls } from './tool-calls';
import { TurnError } from './turn-error';

/**
 * An answer of the agent (spec §9.4, §11.1) as sanitized Markdown with its tool calls folded away.
 * An aborted answer says why it stopped ("abgebrochen (Zeitlimit)"); a failed one shows its
 * reason. Texts: `chat.abort.*`.
 */
@Component({
  selector: 'ta-agent-answer',
  imports: [TranslocoPipe, MarkdownView, ToolCalls, TurnError],
  templateUrl: './agent-answer.html',
  host: { class: 'flex max-w-full flex-col gap-1' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentAnswer {
  readonly message =
    input.required<
      Pick<ChatMessage, 'text' | 'status' | 'abortReason' | 'errorCode' | 'tools' | 'omittedTools'>
    >();
  readonly time = input('');
  readonly canRetry = input(false);
  readonly retry = output();

  protected readonly failed = computed(() => this.message().status === 'failed');
  /** The key of the abort text; `null` unless the answer was aborted. */
  protected readonly abortKey = computed(() => {
    const { status, abortReason } = this.message();
    return status === 'aborted' ? `chat.abort.${abortReason ?? 'unknown'}` : null;
  });
}
