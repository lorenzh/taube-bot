import { InjectionToken } from '@angular/core';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';

/** The browser's WebAuthn calls; tests replace them, because jsdom has no authenticator. */
export interface WebAuthnBrowser {
  readonly supported: () => boolean;
  readonly startRegistration: typeof startRegistration;
  readonly startAuthentication: typeof startAuthentication;
}

export const WEBAUTHN_BROWSER = new InjectionToken<WebAuthnBrowser>('WEBAUTHN_BROWSER', {
  factory: () => ({
    supported: browserSupportsWebAuthn,
    startRegistration,
    startAuthentication,
  }),
});
