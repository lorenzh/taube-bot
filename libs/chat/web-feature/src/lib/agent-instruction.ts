import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Instruction } from '@taube-bot/agents/contracts';

@Component({
  selector: 'ta-agent-instruction',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe],
  templateUrl: './agent-instruction.html',
  host: { class: 'block space-y-1.5' },
})
export class AgentInstruction {
  readonly value = input.required<string>();
  readonly locked = input.required<boolean>();
  readonly hint = input<string>();
  readonly edited = output<string>();
  protected readonly tooLong = computed(() => !Instruction.safeParse(this.value()).success);
}
