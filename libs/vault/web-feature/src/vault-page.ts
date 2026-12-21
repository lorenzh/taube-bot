import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { type VaultEntry } from '@taube-bot/vault/contracts';
import { provideVaultTexts } from './i18n/vault-texts';
import { VaultApi } from './vault-api';
import { Entry } from './entry';
import { Rules } from './rules';
import { VaultStatus } from './status';
@Component({
  selector: 'ta-vault-page',
  providers: [provideVaultTexts(), VaultApi],
  imports: [TranslocoPipe, HlmButton, RouterLink, Rules, Entry, VaultStatus],
  templateUrl: './vault-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VaultPage {
  readonly id = input<string>();
  protected readonly serverArea = { area: 'server' };
  protected readonly api = inject(VaultApi);
  private readonly router = inject(Router);
  protected readonly entries = signal<VaultEntry[]>([]);
  protected readonly editing = signal(false);
  protected readonly selected = computed(
    () => this.entries().find((row) => row.id === this.id()) ?? null,
  );
  protected stateLabel(entry: VaultEntry) {
    return 'vault.state.' + entry.state;
  }
  constructor() {
    this.load();
  }
  protected load() {
    void this.api.run(async () => {
      this.entries.set(await this.api.list());
      await this.api.loadAgents();
    });
  }
  protected saved(entry: VaultEntry) {
    this.entries.update((list) => [entry, ...list.filter((row) => row.id !== entry.id)]);
    this.editing.set(false);

    if (!this.id()) void this.router.navigate(['/vault', entry.id]);
  }
  protected deleted() {
    void this.router.navigate(['/vault']);
  }
}
