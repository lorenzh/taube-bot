import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Instruction } from '@taube-bot/agents/contracts';
import { SourceEditor } from '@taube-bot/chat/web-ui';

@Component({
  selector: 'ta-agent-instruction',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, SourceEditor],
  templateUrl: './agent-instruction.html',
  host: { class: 'block space-y-1.5' },
})
export class AgentInstruction {
  readonly value = input.required<string>();
  readonly locked = input.required<boolean>();
  readonly edited = output<string>();
  protected readonly textareaId = 'agent-instruction';
  protected readonly language = 'markdown';
  protected readonly tooLong = computed(() => !Instruction.safeParse(this.value()).success);
}
