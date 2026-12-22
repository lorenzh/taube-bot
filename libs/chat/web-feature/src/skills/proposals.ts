import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import type { SkillBundle, SkillProposal } from '@taube-bot/agents/contracts/skills';
import { SkillsApi } from '@taube-bot/chat/web-data-access/skills';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { provideSkillTexts } from './texts';
import { SkillFiles, SkillStatus } from './shared';

@Component({
  selector: 'ta-skill-proposals',
  imports: [HlmButton, TranslocoPipe, SkillFiles, SkillStatus],
  providers: [SkillsApi, provideSkillTexts()],
  templateUrl: './proposals.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillProposals {
  readonly chat = input<string>();
  readonly request = input<string | null>();
  readonly scope = input<string>();
  readonly changed = output<void>();
  protected readonly api = inject(SkillsApi);
  protected readonly pending = signal<SkillProposal[]>([]);
  protected readonly review = signal<{ id: number; bundle: SkillBundle } | null>(null);
  private retry = false;
  constructor() {
    effect(() => {
      this.request();
      this.chat();
      untracked(() => void this.reload());
    });
  }
  private async reload() {
    if (this.api.busy()) {
      this.retry = true;
      return;
    }
    this.retry = false;
    const data = await this.api.send({ action: 'status' });
    if (data) this.pending.set((data.proposals ?? []).filter((p) => this.match(p)));
    if (this.retry) await this.reload();
  }
  private match(p: SkillProposal) {
    if (p.status !== 'pending') return false;
    if (this.chat()) return p.agentId === this.chat();
    return this.scope() === '@global' || p.scope === this.scope();
  }
  protected action(value: string) {
    return 'skills.' + value;
  }
  protected async inspect(p: SkillProposal) {
    const data = await this.api.send({
      action: 'inspect',
      name: p.name,
      source: p.source,
      ref: p.ref,
    });
    if (data?.bundle) this.review.set({ id: p.id, bundle: data.bundle });
    if (this.retry) await this.reload();
  }
  protected async decide(id: number, action: 'approve' | 'reject') {
    if (!(await this.api.send({ action, id }))) return;
    this.review.set(null);
    this.pending.update((list) => list.filter((p) => p.id !== id));
    this.changed.emit();
    await this.reload();
  }
}
