import { InjectionToken } from '@angular/core';
import type { startAuthentication, startRegistration } from '@simplewebauthn/browser';

/** The browser's WebAuthn calls; tests replace them, because jsdom has no authenticator. */
export interface WebAuthnBrowser {
  readonly supported: () => boolean;
  readonly startRegistration: typeof startRegistration;
  readonly startAuthentication: typeof startAuthentication;
}

/** The same check as `browserSupportsWebAuthn` of the library, without loading it. */
const supported = (): boolean => typeof globalThis.PublicKeyCredential === 'function';

/**
 * The library is loaded when a ceremony starts, not with the app: it is about 15 kB, and only
 * the login, the setup and the settings page ever call it.
 */
export const WEBAUTHN_BROWSER = new InjectionToken<WebAuthnBrowser>('WEBAUTHN_BROWSER', {
  factory: () => ({
    supported,
    startRegistration: async (...args) =>
      (await import('@simplewebauthn/browser')).startRegistration(...args),
    startAuthentication: async (...args) =>
      (await import('@simplewebauthn/browser')).startAuthentication(...args),
  }),
});
