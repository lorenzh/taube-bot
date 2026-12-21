// Test helper; not part of the public API. Servers in the states the auth tests start from.
import {
  createHarness,
  registerPasskey,
  setupTokenFromLog,
  type HarnessOptions,
} from './auth-harness';

/** A server whose start wrote the setup token to the log, before any passkey exists. */
export function freshServer(options: HarnessOptions = {}) {
  const harness = createHarness(options);
  harness.auth.announceSetupToken();
  return { ...harness, setupToken: setupTokenFromLog(harness.logLines) };
}

/** A server with one passkey, registered by `owner`, who is signed in. */
export async function serverWithOwner(options: HarnessOptions = {}) {
  const server = freshServer(options);
  const owner = server.browser();
  const phone = server.authenticator();
  const registered = await registerPasskey(owner, phone, {
    setupToken: server.setupToken,
    name: 'Pixel 7',
  });
  if (registered.status !== 200) throw new Error(`registration failed: ${registered.status}`);
  return { ...server, owner, phone };
}
