import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { HlmInput } from '@taube-bot/shared/helm/input';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';
import { PASSKEY_NAME_MAX_LENGTH, SETUP_TOKEN_MAX_LENGTH } from './input-limits';

export interface SetupSubmission {
  readonly setupToken: string;
  readonly name: string;
}

/**
 * The setup of the first owner (spec §11.4): the setup token from the server log and a
 * name for the first passkey. Texts come from the keys `auth.setup.*`.
 */
@Component({
  selector: 'ta-setup-form',
  imports: [HlmButton, HlmInput, TranslocoPipe, ErrorMessagePipe],
  templateUrl: './setup-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupForm {
  readonly busy = input(false);
  readonly failure = input<string | null>(null);
  /** The name the passkey gets unless the user types another. */
  readonly defaultName = input.required<string>();
  readonly submitted = output<SetupSubmission>();

  private readonly token = signal('');
  private readonly typedName = signal<string | null>(null);

  protected readonly tokenMax = SETUP_TOKEN_MAX_LENGTH;
  protected readonly nameMax = PASSKEY_NAME_MAX_LENGTH;
  protected readonly tokenValue = this.token.asReadonly();
  protected readonly name = computed(() => this.typedName() ?? this.defaultName());
  protected readonly tokenTooLong = computed(() => this.token().length > SETUP_TOKEN_MAX_LENGTH);
  protected readonly nameTooLong = computed(() => this.name().length > PASSKEY_NAME_MAX_LENGTH);
  protected readonly canSubmit = computed(
    () =>
      !this.busy() &&
      this.token().trim() !== '' &&
      !this.tokenTooLong() &&
      this.name().trim() !== '' &&
      !this.nameTooLong(),
  );

  protected setToken(event: Event): void {
    this.token.set((event.target as HTMLInputElement).value);
  }

  protected setName(event: Event): void {
    this.typedName.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (this.canSubmit()) {
      this.submitted.emit({ setupToken: this.token().trim(), name: this.name().trim() });
    }
  }
}
