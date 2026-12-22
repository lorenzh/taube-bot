import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import {
  AGENT_NAME_MAX_LENGTH,
  INSTRUCTION_MAX_BYTES,
  utf8Length,
} from '@taube-bot/agents/contracts';
import { AgentCreateStore } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { provideChatTexts } from '../i18n/chat-texts';
import { AgentOptions } from '../lib/agent-options';
import { injectOnline } from '../lib/online';

@Component({
  selector: 'ta-agent-create-page',
  imports: [RouterLink, HlmButton, HlmInput, TranslocoPipe, ErrorMessagePipe, AgentOptions],
  providers: [provideChatTexts(), AgentCreateStore],
  templateUrl: './agent-create.page.html',
  host: { class: 'mx-auto block w-full max-w-xl space-y-4 p-4' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class AgentCreatePage {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly store = inject(AgentCreateStore);
  protected readonly nameLimit = AGENT_NAME_MAX_LENGTH;
  protected readonly nameTooLong = computed(
    () => this.store.draft().name.trim().length > this.nameLimit,
  );
  protected readonly online = injectOnline();
  protected readonly busy = computed(() => this.store.phase() !== 'ready');
  protected readonly tooLong = computed(
    () => utf8Length(this.store.draft().instruction) > INSTRUCTION_MAX_BYTES,
  );

  constructor() {
    void this.store.load();
  }

  protected async create(event: Event) {
    event.preventDefault();
    if (!this.online() || !this.store.valid()) return;
    const agent = await this.store.save();
    if (agent && !this.destroyRef.destroyed)
      await this.router.navigate(['/agents', agent.id], { replaceUrl: true });
  }
}
