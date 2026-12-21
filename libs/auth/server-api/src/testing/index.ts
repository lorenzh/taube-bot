// Test support for other projects (`@taube-bot/auth/server-api/testing`): sign in with a
// software passkey in tests of routes behind `requireSession`. Never import it in app code.
export { registerPasskey, signIn } from './auth-harness';
export { createBrowser, type Browser } from './browser';
export { createSoftAuthenticator, type SoftAuthenticator } from './soft-authenticator';
