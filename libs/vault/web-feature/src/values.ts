import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { SetValuesInput, type VaultEntry } from '@taube-bot/vault/contracts';
import { takeValues } from './entry-form';
import { pathFor, VaultApi } from './vault-api';
const SHORT_LENGTH = 8;
@Component({
  selector: 'ta-vault-values',
  imports: [TranslocoPipe, HlmButton],
  templateUrl: './values.html',
  styleUrl: './fields.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Values {
  readonly entry = input.required<VaultEntry>();
  readonly saved = output<VaultEntry>();
  private readonly api = inject(VaultApi);
  protected readonly short = signal(false);
  protected readonly invalid = signal(false);
  protected check(form: HTMLFormElement) {
    this.short.set(
      Array.from(form.querySelectorAll('input')).some(
        ({ value }) => value.length > 0 && Array.from(value).length < SHORT_LENGTH,
      ),
    );
  }
  protected save(form: HTMLFormElement) {
    const entry = this.entry();
    const parsed = SetValuesInput.safeParse({
      rulesHash: entry.rulesHash,
      values: takeValues(form),
    });
    this.short.set(false);
    this.invalid.set(!parsed.success);
    if (!parsed.success) return;
    void this.api.run(async () =>
      this.saved.emit(await this.api.change('PUT', pathFor(entry) + '/values', parsed.data)),
    );
  }
}
