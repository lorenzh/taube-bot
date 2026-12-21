import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { RoutineInput, type Routine, type RoutineCommand } from '@taube-bot/routines/contracts';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { translateOptions } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';

@Component({
  selector: 'ta-routine-form',
  imports: [HlmInput, FormsModule, TranslocoPipe, HlmButton, SelectRow],
  templateUrl: './routine-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutineForm {
  readonly row = input.required<Routine | null>();
  readonly submitCommand = output<RoutineCommand>();
  readonly cancelled = output<void>();
  readonly scheduleEdited = output<void>();
  protected readonly name = linkedSignal(() => this.row()?.name ?? '');
  protected readonly schedule = linkedSignal(() => this.row()?.schedule ?? '');
  protected readonly prompt = linkedSignal(() => this.row()?.prompt ?? '');
  protected readonly notify = linkedSignal(() => this.row()?.notify ?? 'on-error');
  protected readonly catchUp = linkedSignal(() => this.row()?.catchUp ?? 'once');
  protected readonly enabled = linkedSignal(() => this.row()?.enabled ?? true);
  protected readonly notices = translateOptions(
    'notices',
    RoutineInput.shape.notify.removeDefault().options,
  );
  protected readonly missed = translateOptions(
    'missed',
    RoutineInput.shape.catchUp.removeDefault().options,
  );
  protected readonly invalid = signal(false);

  protected save() {
    const parsed = RoutineInput.safeParse({
      name: this.name(),
      schedule: this.schedule(),
      prompt: this.prompt(),
      enabled: this.enabled(),
      notify: this.notify(),
      catchUp: this.catchUp(),
    });
    this.invalid.set(!parsed.success);
    if (!parsed.success) return;
    const row = this.row();
    this.submitCommand.emit(
      row
        ? { action: 'update', id: row.id, input: parsed.data }
        : { action: 'add', input: parsed.data },
    );
  }
}
