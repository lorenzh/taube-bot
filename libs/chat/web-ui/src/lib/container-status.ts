import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { ChatContainer } from '@taube-bot/chat/contracts';
import { statusOf, type StatusTone } from './status-of';

const TONES: Record<StatusTone, string> = {
  neutral: 'bg-muted text-muted-foreground',
  warn: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  good: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  busy: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200',
  bad: 'bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200',
};

/**
 * The state of an agent's container (spec §2.1, §11.1): "Gestoppt", "Container startet",
 * "Setup", "Bereit", "Arbeitet", "Sub-Agents laufen (N)" or "Fehler: Ursache" as a pill, or
 * as plain text under the name. Texts: `chat.status.*`, `chat.cause.*`.
 */
@Component({
  selector: 'ta-container-status',
  imports: [TranslocoPipe],
  templateUrl: './container-status.html',
  host: {
    '[class]': 'classes()',
    '[attr.data-state]': 'container().state',
    'data-testid': 'container-status',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContainerStatus {
  readonly container = input.required<ChatContainer>();
  readonly variant = input<'pill' | 'text'>('pill');

  protected readonly view = computed(() => statusOf(this.container()));
  protected readonly classes = computed(() =>
    this.variant() === 'text'
      ? 'text-muted-foreground text-xs'
      : `inline-flex min-h-[22px] min-w-0 items-center rounded-full px-2 py-0.5 text-xs font-medium wrap-anywhere ${TONES[this.view().tone]}`,
  );
}
