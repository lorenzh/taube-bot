import type { Clock } from '@taube-bot/platform/server-kit';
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
  options?: { readonly secret?: string; readonly timeoutMs?: number; readonly clock?: Clock },
) => FakeSetup {
  const running: FakeLauncher[] = [];
  afterEach(async () => {
    await Promise.all(running.splice(0).map((fake) => fake.stop()));
  });
  return (handlers, { secret, timeoutMs, clock } = {}) => {
    const fake = startFakeLauncher(handlers);
    running.push(fake);
    const client = createLauncherClient({
      baseUrl: fake.url,
      secret: secret ?? fake.secret,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
      ...(clock === undefined ? {} : { clock }),
    });
    return { fake, client };
  };
}
