import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ErrorMessagePipe } from '@taube-bot/shared/i18n';

/**
 * The sign-in with a passkey (spec §11.4): one button and the reason of the last failure.
 * Texts come from the keys `auth.login.*` of the auth scope (provided by the page).
 */
@Component({
  selector: 'ta-login-card',
  imports: [HlmButton, TranslocoPipe, ErrorMessagePipe],
  templateUrl: './login-card.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginCard {
  readonly busy = input(false);
  /** Error code of the last failed attempt. */
  readonly failure = input<string | null>(null);
  readonly signIn = output();
}
