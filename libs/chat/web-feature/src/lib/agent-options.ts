import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import {
  WORKING_MODES,
  type Agent,
  type Backend,
  type SubagentTarget,
} from '@taube-bot/agents/contracts';
import { SelectRow } from '@taube-bot/shared/ui';

export const backendNames: Record<Backend, string> = {
  claude: 'Claude',
  codex: 'Codex',
  grok: 'Grok',
};
type Options = Pick<Agent, 'backend' | 'model' | 'effort' | 'workingMode'>;

@Component({
  selector: 'ta-agent-options',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SelectRow, TranslocoPipe],
  templateUrl: './agent-options.html',
  host: { class: 'block divide-y rounded-xl border' },
})
export class AgentOptions {
  readonly draft = input.required<Options>();
  readonly targets = input.required<readonly SubagentTarget[]>();
  readonly locked = input.required<boolean>();
  readonly edited = output<Partial<Options>>();
  protected readonly target = computed(() =>
    this.targets().find((row) => row.target === this.draft().backend),
  );
  private readonly standard = translateSignal('settings.standard');
  private readonly self = translateSignal('settings.self');
  private readonly orchestrator = translateSignal('mode.orchestrator');
  protected readonly modes = computed(() =>
    WORKING_MODES.map((value) => ({ value, label: this[value](), description: '' })),
  );
  protected readonly backends = computed(() =>
    this.targets().map(({ target: value }) => ({
      value,
      label: backendNames[value],
      description: '',
    })),
  );
  protected readonly backendName = computed(() => {
    const draft = this.draft();
    return !this.target() ? ' · ' + backendNames[draft.backend] : '';
  });
  protected readonly models = computed(() => this.options(this.target()?.models));
  protected readonly efforts = computed(() => this.options(this.target()?.efforts));
  protected readonly missingModel = computed(() =>
    this.fallback(this.draft().model, this.target()?.models),
  );
  protected readonly missingEffort = computed(() =>
    this.fallback(this.draft().effort, this.target()?.efforts),
  );

  private options(ids: string[] = []) {
    return [
      { value: '', label: this.standard(), description: '' },
      ...ids.map((value) => ({ value, label: value, description: '' })),
    ];
  }

  // Show a previous selection without offering it as a new choice.
  private fallback(value?: string | null, ids: string[] = []) {
    return value && !ids.includes(value) ? ' · ' + value : '';
  }
}
