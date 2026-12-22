import { LiveSettingsForm } from '../live/live-settings';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft } from '@ng-icons/lucide';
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
import { AgentSettingsStore } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { AgentFilePreview } from '../lib/agent-file-preview';
import { AgentOptions, backendNames } from '../lib/agent-options';
import { provideChatTexts } from '../i18n/chat-texts';
import { injectOnline } from '../lib/online';

@Component({
  selector: 'ta-agent-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgIcon,
    RouterLink,
    HlmButton,
    TranslocoPipe,
    ErrorMessagePipe,
    AgentOptions,
    LiveSettingsForm,
    AgentFilePreview,
  ],
  providers: [provideIcons({ lucideChevronLeft }), provideChatTexts(), AgentSettingsStore],
  templateUrl: './agent-settings.page.html',
  host: { class: 'mx-auto block w-full max-w-xl space-y-4 px-4 pb-4' },
})
export default class AgentSettingsPage {
  protected readonly names = backendNames;
  readonly id = input.required<string>();
  protected readonly store = inject(AgentSettingsStore);
  protected readonly online = injectOnline();
  protected readonly busy = computed(() => !this.online() || this.store.phase() === 'saving');
  protected readonly confirming = computed(() => this.store.phase() === 'confirm');
  protected readonly locked = computed(() => this.busy() || this.confirming());

  private readonly discard = translateSignal('settings.discard');

  canDeactivate(): boolean {
    if (this.store.phase() === 'saving') return false;
    return !this.store.valid() || window.confirm(this.discard());
  }

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.store.load(id));
    });
  }
}
