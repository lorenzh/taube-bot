import {
  ChangeDetectionStrategy,
  input,
  output,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { ContextSettings, type ContextResult } from '@taube-bot/chat/contracts';
import { MemoryApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { SelectRow } from '@taube-bot/shared/ui';
import { MemoryHeader, MemoryStatus, pageHost, injectDisplay } from './common';
import { SummaryBody } from './summary-body';
import { bytes } from './presentation';
import { provideMemoryTexts } from './texts';

type Backend = ContextSettings['backend'];
export function setBackend(input: ContextSettings, backend: Backend): ContextSettings {
  if (input.backend === backend) return input;
  return { ...input, backend, model: backend === 'local' ? 'extractive' : '', effort: 'default' };
}

@Component({
  selector: 'ta-settings-feedback',
  imports: [TranslocoPipe, HlmButton, SummaryBody],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-feedback.html',
})
class SettingsFeedback {
  protected readonly bytes = bytes;
  readonly configured = input(false);
  readonly sample = input<ContextResult | null>(null);
  readonly retry = output();
  protected readonly display = injectDisplay();
  protected readonly api = inject(MemoryApi);
}
@Component({
  selector: 'ta-memory-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SettingsFeedback,
    HlmButton,
    HlmInput,
    SelectRow,
    MemoryHeader,
    MemoryStatus,
    TranslocoPipe,
  ],
  providers: [MemoryApi, provideMemoryTexts()],
  host: pageHost,
  templateUrl: './settings.html',
})
export default class MemorySettings {
  protected readonly heading = 'context';
  protected readonly back = '/settings';
  protected messageKey(key: string) {
    return 'memory.' + key;
  }

  protected readonly api = inject(MemoryApi);
  protected readonly display = injectDisplay();
  protected readonly draft = signal<ContextSettings | null>(null);
  protected readonly sample = signal<ContextResult | null>(null);
  protected readonly saved = signal(false);
  private readonly available = signal<string[]>([]);
  private readonly local = translateSignal('local');
  protected readonly backends = computed(() => [
    { value: 'local' as const, label: this.local(), description: '' },
    { value: 'ollama' as const, label: 'Ollama', description: '' },
  ]);
  protected readonly models = computed(() =>
    this.available().map((value) => ({ value, label: value, description: '' })),
  );
  private readonly labels = translateSignal(['standard', 'low', 'medium', 'high']);
  protected readonly efforts = computed(() =>
    (['default', 'low', 'medium', 'high'] as const).map((value, index) => ({
      value,
      label: this.labels()[index] ?? value,
      description: '',
    })),
  );
  protected readonly invalid = computed(() => {
    const value = this.draft();
    return (
      this.api.busy() ||
      !ContextSettings.safeParse(value).success ||
      (value?.backend === 'ollama' && !this.available().includes(value.model))
    );
  });
  protected readonly ranges = [
    { key: 'window', min: 0, max: 10 },
    { key: 'budget', min: 400, max: 4000 },
    { key: 'retentionDays', min: 0, max: 90 },
  ] as const;
  constructor() {
    void this.load();
  }
  protected async load() {
    const response = await this.api.context({ action: 'settings' });
    if (response?.settings) this.draft.set(response.settings);
    this.available.set(response?.models ?? []);
  }
  protected backend(current: ContextSettings, backend: Backend) {
    this.patch(setBackend(current, backend));
  }
  protected hint(key: string) {
    return 'memory.' + key + 'Hint';
  }
  protected number(key: 'window' | 'budget' | 'retentionDays', value: number) {
    this.patch({ [key]: value });
  }
  protected patch(fields: Partial<ContextSettings>) {
    this.draft.update((value) => (value ? { ...value, ...fields } : null));
    this.sample.set(null);
    this.saved.set(false);
  }
  protected async submit(action: 'test' | 'saveSettings') {
    const settings = this.draft();
    if (!settings || this.invalid()) return;
    this.sample.set(null);
    this.saved.set(false);
    const result = await this.api.context({ action, settings });
    if (!result) return;
    if (action === 'test') this.sample.set(result);
    else this.saved.set(true);
  }
}
