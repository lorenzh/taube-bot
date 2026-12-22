import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe, translateSignal } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucidePencil, lucideEye } from '@ng-icons/lucide';
import { AgentFileStore } from '@taube-bot/chat/web-data-access';
import { SourceView } from '@taube-bot/chat/web-ui';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { AgentFileStatus } from '../lib/agent-file-status';
import { provideChatTexts } from '../i18n/chat-texts';
import { injectOnline } from '../lib/online';

@Component({
  selector: 'ta-agent-file-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslocoPipe, NgIcon, SourceView, HlmButton, AgentFileStatus],
  providers: [
    provideChatTexts(),
    AgentFileStore,
    provideIcons({ lucideChevronLeft, lucidePencil, lucideEye }),
  ],
  templateUrl: './agent-file.page.html',
  host: { class: 'mx-auto block w-full max-w-xl space-y-4 px-4 pb-4' },
})
export default class AgentFilePage {
  readonly id = input.required<string>();
  readonly field = input.required<'instruction' | 'setupScript'>();
  protected readonly store = inject(AgentFileStore);
  protected readonly online = injectOnline();
  protected readonly editing = signal(false);
  protected readonly setup = computed(() => this.field() === 'setupScript');
  protected readonly title = computed(() =>
    this.setup() ? 'chat.settings.setup' : 'chat.settings.instructions',
  );
  protected readonly empty = computed(() =>
    this.setup() ? 'chat.settings.emptySetup' : 'chat.settings.emptyInstructions',
  );
  protected readonly saving = computed(() => this.store.phase() === 'saving');
  protected readonly writable = computed(() => !!this.store.agent() && !this.store.blocked());
  protected readonly canSave = computed(
    () =>
      this.online() &&
      !this.saving() &&
      this.store.valid() &&
      this.store.dirty() &&
      !this.store.conflict(),
  );
  protected readonly language = computed(() => (this.setup() ? 'bash' : 'markdown'));
  private readonly discard = translateSignal('settings.discard');

  constructor() {
    effect(() => {
      const id = this.id();
      const field = this.field();
      untracked(() => {
        this.editing.set(false);
        void this.store.load(id, field);
      });
    });
  }

  canDeactivate(): boolean {
    return !this.saving() && (!this.store.dirty() || window.confirm(this.discard()));
  }

  protected reload() {
    if (!this.canDeactivate()) return;
    this.editing.set(false);
    void this.store.load(this.id(), this.field());
  }

  protected async save() {
    if (!this.canSave()) return;
    await this.store.save();
    if (this.store.phase() === 'saved') this.editing.set(false);
  }
}
