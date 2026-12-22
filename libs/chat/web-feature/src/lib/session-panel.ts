import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePlus, lucideX } from '@ng-icons/lucide';
import type { ChatSessionId, ChatSessionSummary } from '@taube-bot/chat/contracts';
import { ChatStore } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmSheet, HlmSheetImports } from '@taube-bot/shared/helm/sheet';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { injectFormatSettings } from './format-settings';
import { sessionGroups } from './session-groups';
import { SessionGroup } from './session-group';

@Component({
  selector: 'ta-session-panel',
  imports: [HlmButton, HlmSheetImports, TranslocoPipe, NgIcon, ErrorMessagePipe, SessionGroup],
  providers: [provideIcons({ lucidePlus, lucideX })],
  templateUrl: './session-panel.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPanel {
  readonly jumped = output<ChatSessionId>();
  readonly switched = output<ChatSessionId | null>();
  readonly removed = output<ChatSessionId>();
  protected readonly store = inject(ChatStore);
  private readonly sheet = viewChild.required(HlmSheet);
  private readonly format = injectFormatSettings();
  private readonly now = signal(new Date());
  protected readonly groups = computed(() =>
    sessionGroups(this.store.sessions(), this.format(), this.now()),
  );
  protected readonly options = signal<ChatSessionSummary | null>(null);
  protected readonly busy = signal(false);
  protected readonly blocked = computed(
    () => this.busy() || this.store.sessionsLoading() || this.store.sending(),
  );
  protected readonly empty = computed(
    () => !this.store.sessionsLoading() && !this.store.actionFailure() && !this.groups().length,
  );

  open() {
    this.now.set(new Date());
    this.options.set(null);
    this.sheet().open();
    void this.store.loadSessions();
  }

  close() {
    this.sheet().close();
  }

  protected async select(row?: ChatSessionSummary) {
    if (this.blocked()) return;
    this.busy.set(true);
    const previous = this.store.selectedSessionId();
    const done = row
      ? await this.store.selectSession(row.chatSessionId)
      : await this.store.startNewSession();
    this.busy.set(false);
    if (done) {
      this.close();
      this.switched.emit(previous);
    }
  }

  protected async edit(row: ChatSessionSummary, title: string | null, keep: boolean) {
    if (this.blocked()) return;
    this.busy.set(true);
    const selected = this.store.selectedSessionId() === row.chatSessionId;
    const done =
      title === null
        ? await this.store.deleteSession(row.chatSessionId, keep)
        : await this.store.renameSession(row.chatSessionId, title);
    this.busy.set(false);
    if (!done) return;
    this.options.set(null);
    if (title === null) {
      if (selected) this.switched.emit(row.chatSessionId);
      this.removed.emit(row.chatSessionId);
    }
  }
}
