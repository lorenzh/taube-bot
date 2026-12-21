import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ServerStatusStore } from './server-status';

/** Start page. Placeholder until the agent list exists (T42). */
@Component({
  selector: 'ta-agent-list-page',
  imports: [TranslocoPipe],
  template: `
    <section class="space-y-2 p-4">
      <h2 class="text-xl font-semibold">{{ 'startPage.heading' | transloco }}</h2>
      <p class="text-muted-foreground" data-testid="server-status">
        {{ 'startPage.serverStatus' | transloco: { status: (statusKey() | transloco) } }}
      </p>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AgentListPage {
  private readonly serverStatus = inject(ServerStatusStore);

  protected readonly statusKey = computed(() => `startPage.status.${this.serverStatus.status()}`);
}
