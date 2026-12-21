import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ContainerStatus } from './container-status';
import type { AgentRowView } from './agent-row-view';

/** One agent of the list (spec §11.1): name, state, backend, mode, sub-agents and last message. Texts: `chat.mode.*`. */
@Component({
  selector: 'ta-agent-row',
  imports: [RouterLink, TranslocoPipe, ContainerStatus],
  templateUrl: './agent-row.html',
  host: { class: 'block', role: 'listitem', 'data-testid': 'agent-row' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentRow {
  readonly row = input.required<AgentRowView>();

  protected readonly initial = computed(() => [...this.row().name][0]?.toUpperCase() ?? '?');
  protected readonly modeKey = computed(() => `chat.mode.${this.row().mode}`);
  protected readonly subagents = computed(() => this.row().container?.subagents ?? 0);
}
