import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus } from '@ng-icons/lucide';
import { AgentListStore } from '@taube-bot/chat/web-data-access';
import { AgentList } from '@taube-bot/chat/web-ui';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { provideChatTexts } from '../i18n/chat-texts';
import { injectFormatSettings } from '../lib/format-settings';
import { rowViewOf } from '../lib/row-view';

/**
 * The agent list (spec §11.1): every agent with its container state, last message, backend and
 * running sub-agents, kept current by the realtime stream while the page is open.
 */
@Component({
  selector: 'ta-agent-list-page',
  imports: [RouterLink, NgIcon, AgentList, ErrorMessagePipe, HlmButton, TranslocoPipe],
  providers: [provideIcons({ lucidePlus }), provideChatTexts(), AgentListStore],
  templateUrl: './agent-list.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AgentListPage {
  protected readonly store = inject(AgentListStore);
  private readonly format = injectFormatSettings();

  protected readonly rows = computed(() =>
    this.store.rows().map((row) => rowViewOf(row, this.format())),
  );

  constructor() {
    this.store.listen();
    void this.store.load();
  }
}
