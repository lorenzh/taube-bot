import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { type ServerStatus, ServerStatusStore } from './server-status';

const STATUS_LABELS: Record<ServerStatus, string> = {
  checking: 'wird geprüft',
  reachable: 'erreichbar',
  unreachable: 'nicht erreichbar',
};

/** Start page. Placeholder until the agent list exists (T42). */
@Component({
  selector: 'ta-agent-list-page',
  template: `
    <section class="space-y-2 p-4">
      <h2 class="text-xl font-semibold">Agents</h2>
      <p class="text-muted-foreground" data-testid="server-status">Server: {{ statusLabel() }}</p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AgentListPage {
  private readonly serverStatus = inject(ServerStatusStore);

  protected readonly statusLabel = computed(() => STATUS_LABELS[this.serverStatus.status()]);
}
