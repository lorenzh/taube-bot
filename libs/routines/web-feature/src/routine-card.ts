import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { type Routine, type RoutineCommand } from '@taube-bot/routines/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { RoutineApi } from './routine-api';
import { historyTime, ROUTINE_FORMATS, scheduleTime, statusLabel } from './routine-view';

@Component({
  selector: 'ta-routine-card',
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './routine-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'bg-card text-card-foreground block space-y-3 rounded-xl border p-4 wrap-anywhere shadow-xs',
  },
})
export class RoutineCard {
  readonly row = input.required<Routine>();
  readonly showHistory = input.required<boolean>();
  readonly edit = output<void>();
  readonly run = output<RoutineCommand>();
  private readonly api = inject(RoutineApi);
  private readonly formats = inject(ROUTINE_FORMATS);
  protected readonly deleting = signal(false);
  private readonly zone = computed(() => this.api.data()?.timezone ?? this.row().timezone);
  protected readonly next = computed(() =>
    scheduleTime(this.row().nextRun, this.zone(), this.formats()),
  );
  protected readonly last = computed(() =>
    scheduleTime(this.row().lastRun, this.zone(), this.formats()),
  );
  protected readonly status = computed(() => statusLabel(this.row().lastStatus ?? ''));
  protected readonly history = computed(() =>
    this.api.data()?.history.map((item) => ({
      at: historyTime(item.at, this.zone(), this.formats()),
      status: statusLabel(item.status),
      result: item.result,
    })),
  );
  protected toggle() {
    const { enabled, id } = this.row();
    this.run.emit(
      enabled ? { action: 'pause', id } : { action: 'update', id, input: { enabled: true } },
    );
  }
  protected remove() {
    this.run.emit({ action: 'remove', id: this.row().id });
  }
  protected openHistory() {
    this.run.emit({ action: 'history', id: this.row().id });
  }
}
