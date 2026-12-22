import { ChangeDetectionStrategy, Component, computed, input, inject, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { AgentFileStore } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';

@Component({
  selector: 'ta-agent-file-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoPipe, HlmButton, ErrorMessagePipe],
  templateUrl: './agent-file-status.html',
  host: { class: 'contents' },
})
export class AgentFileStatus {
  readonly online = input.required<boolean>();
  readonly retryLoad = output<void>();
  protected readonly store = inject(AgentFileStore);
  protected readonly retry = computed(
    () => this.store.conflict() || this.store.phase() === 'failed' || this.store.blocked(),
  );
  protected readonly warning = computed(() => {
    if (this.store.blocked())
      return this.store.agent()?.setupScriptState === 'too-large'
        ? 'chat.settings.setupTooLarge'
        : 'chat.settings.setupNotFile';
    if (this.store.conflict()) return 'chat.file.conflict';
    if (!this.store.valid()) return 'chat.file.limit';
    return this.online() ? null : 'chat.settings.offline';
  });
}
