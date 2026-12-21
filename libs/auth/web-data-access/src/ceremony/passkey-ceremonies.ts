import { inject, Injectable } from '@angular/core';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { AUTH_CLIENT_ERROR } from '../auth-client-error.constants';
import { AuthApi } from '../api/auth-api';
import { ceremonyFailureCode } from './ceremony-failure';
import { WEBAUTHN_BROWSER } from './webauthn';

export interface RegistrationCeremony {
  /** The name the passkey gets in the list. */
  readonly name: string;
  /** Only for the first passkey, or after a recovery (spec §11.4). */
  readonly setupToken?: string;
  /** True for the first passkey, so that it signs this device in. */
  readonly createSession: boolean;
}

type Outcome = Result<void, string>;

const done: Outcome = ok(undefined);

/**
 * The two passkey ceremonies of spec §11.4 as the app runs them: ask the server for options,
 * let the browser and its authenticator answer, hand the answer back for verification.
 */
@Injectable({ providedIn: 'root' })
export class PasskeyCeremonies {
  private readonly api = inject(AuthApi);
  private readonly webauthn = inject(WEBAUTHN_BROWSER);

  async signIn(): Promise<Outcome> {
    if (!this.webauthn.supported()) return err(AUTH_CLIENT_ERROR.unsupported);
    const options = await this.api.authenticationOptions();
    if (!options.ok) return options;
    try {
      const response = await this.webauthn.startAuthentication({ optionsJSON: options.value });
      const verified = await this.api.verifyAuthentication(response);
      return verified.ok ? done : verified;
    } catch (error) {
      return err(ceremonyFailureCode(error));
    }
  }

  async register({ name, setupToken, createSession }: RegistrationCeremony): Promise<Outcome> {
    if (!this.webauthn.supported()) return err(AUTH_CLIENT_ERROR.unsupported);
    const options = await this.api.registrationOptions(
      setupToken === undefined ? { name } : { name, setupToken },
    );
    if (!options.ok) return options;
    try {
      const response = await this.webauthn.startRegistration({ optionsJSON: options.value });
      const verified = await this.api.verifyRegistration({ response, name, createSession });
      return verified.ok ? done : verified;
    } catch (error) {
      return err(ceremonyFailureCode(error));
    }
  }
}
