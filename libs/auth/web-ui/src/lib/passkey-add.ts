import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { PASSKEY_NAME_MAX_LENGTH } from './input-limits';

/** Adds a passkey from a signed-in session (spec §11.4): a name and a button. Texts: `auth.passkeys.add.*`. */
@Component({
  selector: 'ta-passkey-add',
  imports: [HlmButton, HlmInput, TranslocoPipe],
  templateUrl: './passkey-add.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasskeyAdd {
  readonly busy = input(false);
  readonly added = output<string>();

  protected readonly nameMax = PASSKEY_NAME_MAX_LENGTH;
  protected readonly name = signal('');
  protected readonly nameTooLong = computed(() => this.name().length > PASSKEY_NAME_MAX_LENGTH);
  protected readonly canAdd = computed(
    () => !this.busy() && this.name().trim() !== '' && !this.nameTooLong(),
  );

  protected setName(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.canAdd()) return;
    this.added.emit(this.name().trim());
    this.name.set('');
  }
}
