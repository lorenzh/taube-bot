import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ProposalApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { provideChatTexts } from '../i18n/chat-texts';

@Component({
  selector: 'ta-global-editor',
  imports: [TranslocoPipe, HlmButton],
  providers: [provideChatTexts()],
  templateUrl: './global-editor.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GlobalEditor {
  private readonly api = inject(ProposalApi);
  protected readonly opened = signal(false);
  protected readonly state = signal<'loading' | 'ready' | 'saved' | 'error'>('loading');
  protected readonly instruction = signal('');
  protected readonly script = signal('');
  protected readonly loaded = signal(false);
  protected async toggle() {
    this.opened.update((open) => !open);
    if (!this.opened() || this.loaded()) return;
    const files = await this.api.globals();
    if (!files) {
      this.state.set('error');
      return;
    }
    this.instruction.set(files.instruction);
    this.script.set(files.setupScript);
    this.loaded.set(true);
    this.state.set('ready');
  }
  protected async save() {
    this.state.set('loading');
    const saved = await this.api.globals({
      instruction: this.instruction(),
      setupScript: this.script(),
    });
    this.state.set(saved ? 'saved' : 'error');
  }
}
