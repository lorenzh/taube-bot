import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TranslocoPipe } from '@jsverse/transloco';
import type { Subagent, SubagentDetail } from '@taube-bot/chat/contracts';

import { AgentAnswer, UserMessage } from '@taube-bot/chat/web-ui';
import { HlmButton } from '@taube-bot/shared/helm/button';

function conversation({ row, turns }: SubagentDetail) {
  const fallback = {
    prompt: row.prompt ?? row.title,
    response: row.result ?? '',
    tools: [],
    omitted: 0,
  };
  return (turns?.length ? turns : [fallback]).map((turn) => ({
    prompt: { text: turn.prompt, kind: null },
    answer: {
      text: turn.response,
      tools: turn.tools,
      omittedTools: turn.omitted,
      status: 'complete' as const,
      abortReason: null,
      errorCode: null,
    },
  }));
}

@Component({
  selector: 'ta-child-body',
  imports: [RouterLink, TranslocoPipe, AgentAnswer, UserMessage, HlmButton],
  templateUrl: './child-body.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildBody {
  readonly row = input.required<Subagent>();
  readonly detail = input<SubagentDetail | null>();
  readonly card = input(false);

  protected readonly turns = computed(() => {
    const value = this.detail();
    return value ? conversation(value) : [];
  });
}
