import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { PASSKEY_NAME_MAX_LENGTH } from './input-limits';
import type { PasskeyView } from './passkey-view';

type RowMode = 'view' | 'rename' | 'remove';

/**
 * One passkey with its changes (spec §11.4): rename inline, remove after a confirmation. The
 * last passkey has no remove button; the server refuses it as well. Texts: `auth.passkeys.*`.
 */
@Component({
  selector: 'ta-passkey-row',
  imports: [HlmButton, HlmInput, TranslocoPipe],
  templateUrl: './passkey-row.html',
  host: { role: 'listitem', class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasskeyRow {
  readonly passkey = input.required<PasskeyView>();
  readonly removable = input(false);
  readonly busy = input(false);
  readonly renamed = output<string>();
  readonly removed = output();

  protected readonly nameMax = PASSKEY_NAME_MAX_LENGTH;
  protected readonly mode = signal<RowMode>('view');
  protected readonly draft = signal('');
  protected readonly nameTooLong = computed(() => this.draft().length > PASSKEY_NAME_MAX_LENGTH);
  protected readonly canSave = computed(
    () =>
      !this.busy() &&
      this.draft().trim() !== '' &&
      !this.nameTooLong() &&
      this.draft().trim() !== this.passkey().name,
  );

  protected startRename(): void {
    this.draft.set(this.passkey().name);
    this.mode.set('rename');
  }

  protected setDraft(event: Event): void {
    this.draft.set((event.target as HTMLInputElement).value);
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) return;
    this.renamed.emit(this.draft().trim());
    this.mode.set('view');
  }

  protected confirmRemove(): void {
    this.removed.emit();
    this.mode.set('view');
  }
}
