import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { WORKING_MODES, type Backend } from '@taube-bot/agents/contracts';
import { AgentSettingsStore } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';
import { provideChatTexts } from '../i18n/chat-texts';
import { injectOnline } from '../lib/online';

const names: Record<Backend, string> = { claude: 'Claude', codex: 'Codex', grok: 'Grok' };

@Component({
  selector: 'ta-agent-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, HlmButton, TranslocoPipe, ErrorMessagePipe, SelectRow],
  providers: [provideChatTexts(), AgentSettingsStore],
  templateUrl: './agent-settings.page.html',
  host: { class: 'mx-auto block w-full max-w-xl space-y-4 p-4' },
})
export default class AgentSettingsPage {
  protected readonly names = names;
  readonly id = input.required<string>();
  protected readonly store = inject(AgentSettingsStore);
  protected readonly online = injectOnline();
  protected readonly busy = computed(() => !this.online() || this.store.phase() === 'saving');
  protected readonly confirming = computed(() => this.store.phase() === 'confirm');
  protected readonly locked = computed(() => this.busy() || this.confirming());
  protected readonly unchanged = computed(() => Object.keys(this.store.patch()).length === 0);
  private readonly standard = translateSignal('settings.standard');
  private readonly self = translateSignal('settings.self');
  private readonly orchestrator = translateSignal('mode.orchestrator');
  protected readonly modes = computed(() =>
    WORKING_MODES.map((value) => ({ value, label: this[value](), description: '' })),
  );
  protected readonly backends = computed(() =>
    this.store
      .targets()
      .map(({ target: value }) => ({ value, label: names[value], description: '' })),
  );
  protected readonly backendName = computed(() => {
    const draft = this.store.draft();
    return draft && !this.store.target() ? ' · ' + names[draft.backend] : '';
  });
  protected readonly models = computed(() => this.options(this.store.target()?.models));
  protected readonly efforts = computed(() => this.options(this.store.target()?.efforts));
  protected readonly missingModel = computed(() =>
    this.fallback(this.store.draft()?.model, this.store.target()?.models),
  );
  protected readonly missingEffort = computed(() =>
    this.fallback(this.store.draft()?.effort, this.store.target()?.efforts),
  );

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.store.load(id));
    });
  }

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
