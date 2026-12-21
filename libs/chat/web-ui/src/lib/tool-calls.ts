import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatTool } from '@taube-bot/chat/contracts';

/** The tool calls of an answer, folded away (spec §11.1); lines the server left out count as "+N weitere". Texts: `chat.tools.*`. */
@Component({
  selector: 'ta-tool-calls',
  imports: [TranslocoPipe],
  templateUrl: './tool-calls.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCalls {
  readonly tools = input.required<readonly ChatTool[]>();
  /** Calls beyond the stored lines. */
  readonly omitted = input(0);

  protected readonly total = computed(() => this.tools().length + this.omitted());
}
