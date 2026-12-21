import { afterEach } from 'bun:test';
import { createLauncherClient, type LauncherClient } from '../launcher-client';
import {
  startFakeLauncher,
  type FakeLauncher,
  type Handler,
  type Operation,
} from './fake-launcher';

export interface FakeSetup {
  readonly fake: FakeLauncher;
  readonly client: LauncherClient;
}

/** Registers the cleanup of every fake started through the returned function. */
export function useFakeLauncher(): (
  handlers: Partial<Record<Operation, Handler>>,
  options?: { readonly secret?: string; readonly timeoutMs?: number },
) => FakeSetup {
  const running: FakeLauncher[] = [];
  afterEach(async () => {
    await Promise.all(running.splice(0).map((fake) => fake.stop()));
  });
  return (handlers, { secret, timeoutMs } = {}) => {
    const fake = startFakeLauncher(handlers);
    running.push(fake);
    const client = createLauncherClient({
      baseUrl: fake.url,
      secret: secret ?? fake.secret,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
    return { fake, client };
  };
}
