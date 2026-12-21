import { HlmInput } from '@taube-bot/shared/helm/input';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { type Backend, type LoginCommand, type LoginSession } from '@taube-bot/logins/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { takeCode } from './code';
@Component({
  selector: 'ta-login-challenge',
  host: { class: 'block' },
  imports: [HlmInput, HlmButton, TranslocoPipe],
  templateUrl: './login-challenge.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginChallenge {
  protected readonly linkRel = 'noopener noreferrer';
  readonly session = input.required<LoginSession>();
  readonly backend = input.required<Backend>();
  readonly locked = input.required<boolean>();
  readonly submitCommand = output<LoginCommand>();
  protected readonly invalid = signal(false);
  protected cancel() {
    this.submitCommand.emit({ action: 'cancel', backend: this.backend(), id: this.session().id });
  }
  protected paste(input: HTMLInputElement) {
    const command = takeCode(input, this.session().id);
    this.invalid.set(!command);
    if (command) this.submitCommand.emit(command);
  }
}
