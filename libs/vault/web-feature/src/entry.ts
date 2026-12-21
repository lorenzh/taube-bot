import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { type VaultEntry } from '@taube-bot/vault/contracts';
import { pathFor, VaultApi } from './vault-api';
import { Values } from './values';
@Component({
  selector: 'ta-vault-entry',
  imports: [TranslocoPipe, HlmButton, RouterLink, Values],
  templateUrl: './entry.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Entry {
  readonly entry = input.required<VaultEntry>();
  readonly saved = output<VaultEntry>();
  readonly edit = output<void>();
  readonly deleted = output<void>();
  protected readonly deleting = signal(false);
  protected readonly stateLabel = computed(() => 'vault.state.' + this.entry().state);
  protected readonly modeLabel = computed(
    () => 'vault.modes.' + this.entry().outputMode + '.label',
  );
  protected readonly typeLabel = computed(() => 'vault.types.' + this.entry().type + '.label');
  protected readonly api = inject(VaultApi);
  protected readonly fields = computed(() => Object.entries(this.entry().openFields));
  protected readonly choices = computed(() =>
    this.api
      .agents()
      .map((agent) => ({ ...agent, assigned: this.entry().assignedTo.includes(agent.id) })),
  );
  protected change(method: string, route: string) {
    const path = pathFor(this.entry()) + '/' + route;
    void this.api.run(async () => this.saved.emit(await this.api.change(method, path)));
  }
  protected assign(agent: string, assigned: boolean) {
    this.change(assigned ? 'DELETE' : 'PUT', 'assignments/' + encodeURIComponent(agent));
  }
  protected remove() {
    void this.api.run(async () => {
      await this.api.remove(this.entry());
      this.deleted.emit();
    });
  }
}
