import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { translateOptions } from '@taube-bot/shared/i18n';
import { SelectRow } from '@taube-bot/shared/ui';
import { HlmButton } from '@taube-bot/shared/helm/button';
import {
  interpretersIn,
  UserCreateEntryInput,
  UserUpdateEntryInput,
  VAULT_ENTRY_TYPES,
  OUTPUT_MODES,
  VAULT_LIMITS,
  type VaultEntry,
} from '@taube-bot/vault/contracts';
import { formatFields, openFields, splitNames } from './entry-form';
import { pathFor, VAULT, VaultApi } from './vault-api';

@Component({
  selector: 'ta-vault-rules',
  imports: [FormsModule, TranslocoPipe, SelectRow, HlmButton],
  templateUrl: './rules.html',
  styleUrl: './fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rules {
  readonly entry = input.required<VaultEntry | null>();
  readonly saved = output<VaultEntry>();
  readonly cancelled = output<void>();
  protected readonly api = inject(VaultApi);
  protected readonly limits = VAULT_LIMITS;
  protected readonly types = translateOptions('types', VAULT_ENTRY_TYPES);
  protected readonly modes = translateOptions('modes', OUTPUT_MODES);
  protected readonly name = linkedSignal(() => this.entry()?.name ?? '');
  protected readonly description = linkedSignal(() => this.entry()?.description ?? '');
  protected readonly host = linkedSignal(() => this.entry()?.host ?? '');
  protected readonly programs = linkedSignal(() => this.entry()?.programs.join(', ') ?? '');
  protected readonly type = linkedSignal(() => this.entry()?.type ?? VAULT_ENTRY_TYPES[0]);
  protected readonly mode = linkedSignal(() => this.entry()?.outputMode ?? OUTPUT_MODES[0]);
  protected readonly fields = linkedSignal(() => formatFields(this.entry()?.openFields ?? {}));
  protected readonly names = signal('');
  protected readonly risky = computed(() => interpretersIn(splitNames(this.programs())).join(', '));
  protected readonly confirm = linkedSignal({
    source: this.risky,
    computation: () => false as boolean,
  });
  protected readonly invalid = signal(false);
  protected save() {
    const entry = this.entry();
    const data = {
      name: this.name().trim(),
      description: this.description(),
      host: this.host().trim() || null,
      programs: splitNames(this.programs()),
      type: this.type(),
      outputMode: this.mode(),
      openFields: openFields(this.fields()),
      confirmInterpreters: this.confirm(),
    };
    const parsed = entry
      ? UserUpdateEntryInput.safeParse(data)
      : UserCreateEntryInput.safeParse({ ...data, secretFields: splitNames(this.names()) });
    this.invalid.set(!parsed.success);
    if (!parsed.success || (this.risky() && !this.confirm())) return;
    void this.api.run(async () => {
      this.saved.emit(
        await this.api.change(
          entry ? 'PATCH' : 'POST',
          entry ? pathFor(entry) : VAULT,
          parsed.data,
        ),
      );
    });
  }
}
