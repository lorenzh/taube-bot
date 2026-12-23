import {
  Component,
  ChangeDetectionStrategy,
  inject,
  input,
  linkedSignal,
  resource,
  computed,
  signal,
  DestroyRef,
  effect,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { SelectRow } from '@taube-bot/shared/ui';
import { LiveApi, type LiveSettings } from '@taube-bot/chat/web-data-access';

@Component({
  selector: 'ta-live-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, TranslocoPipe, SelectRow],
  templateUrl: './live-settings.html',
  host: { class: 'block rounded-xl border p-3 text-sm' },
})
export class LiveSettingsForm {
  protected readonly label = 'chat.live.';
  readonly id = input.required<string>();
  readonly locked = input.required<boolean>();
  private readonly api = inject(LiveApi);
  private active?: AbortController;
  protected readonly source = resource({
    params: this.id,
    loader: ({ params, abortSignal }) => this.api.settings(params, abortSignal),
  });
  protected readonly draft = linkedSignal(() =>
    this.source.hasValue() ? this.source.value() : null,
  );
  protected readonly state = signal('idle');
  protected readonly disabled = computed(() => this.locked() || this.state() === 'saving');
  protected readonly fields = ['terminal', 'desktop', 'browser', 'takeover', 'computer'] as const;
  protected readonly resolutions = ['1280x800', '1600x900', '1920x1080'].map((value) => ({
    value,
    label: value,
    description: '',
  }));
  protected readonly valid = computed(() => {
    const minutes = this.draft()?.idleMinutes ?? 0;
    return Number.isInteger(minutes) && minutes > 0 && minutes <= 60;
  });
  constructor() {
    inject(DestroyRef).onDestroy(() => this.active?.abort());
    effect(() => {
      this.id();
      this.active?.abort();
      this.state.set('idle');
    });
  }
  protected requiresDesktop(field: string) {
    return field === 'browser' || field === 'takeover' || field === 'computer';
  }
  protected toggle(field: (typeof this.fields)[number], value: boolean) {
    this.edit({ [field]: value });
  }
  protected edit(change: Partial<LiveSettings>) {
    const draft = this.draft();
    if (!draft) return;
    const next = { ...draft, ...change };
    if (!next.desktop) {
      next.browser = false;
      next.computer = false;
      next.takeover = false;
    }
    this.draft.set(next);
    this.state.set('idle');
  }
  protected async save() {
    const draft = this.draft();
    if (!draft || this.disabled() || !this.valid()) return;
    this.state.set('saving');
    this.active = new AbortController();
    const { signal } = this.active;
    try {
      const value = await this.api.settings(this.id(), signal, draft);
      if (signal.aborted) return;
      this.source.set(value);
      this.state.set('saved');
    } catch {
      if (!signal.aborted) this.state.set('error');
    }
  }
}
