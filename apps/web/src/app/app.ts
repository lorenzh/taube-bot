import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ServerStatus, ServerStatusStore } from './server-status';

const STATUS_LABELS: Record<ServerStatus, string> = {
  checking: 'wird geprüft',
  reachable: 'erreichbar',
  unreachable: 'nicht erreichbar',
};

@Component({
  imports: [RouterOutlet],
  selector: 'ta-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly serverStatus = inject(ServerStatusStore);

  protected readonly statusLabel = computed(() => STATUS_LABELS[this.serverStatus.status()]);
}
