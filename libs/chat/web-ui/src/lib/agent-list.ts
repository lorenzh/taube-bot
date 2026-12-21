import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { AgentRow } from './agent-row';
import type { AgentRowView } from './agent-row-view';

/**
 * The agent list (spec §11.1): the rows in the order they come, and a hint when the server
 * runs without a launcher, because then no container starts. Texts: `chat.list.*`.
 */
@Component({
  selector: 'ta-agent-list',
  imports: [AgentRow, TranslocoPipe],
  templateUrl: './agent-list.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentList {
  readonly rows = input.required<readonly AgentRowView[]>();
  readonly containersUnavailable = input(false);
}
