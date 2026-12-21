import { dispatchCalls, type DispatchCalls } from './calls/dispatch';
import { sessionCalls, type SessionCalls } from './calls/sessions';
import { setupCalls, type SetupCalls } from './calls/setup';
import { streamCalls, type StreamCalls } from './calls/streams';
import type { Launcher } from './run/execute';

/** Taube calls through the launcher's `exec` (spec §10.2); each runs in the container of an agent. */
export type TaubeClient = DispatchCalls & SessionCalls & StreamCalls & SetupCalls;

export function createTaubeClient(launcher: Launcher): TaubeClient {
  return {
    ...dispatchCalls(launcher),
    ...sessionCalls(launcher),
    ...streamCalls(launcher),
    ...setupCalls(launcher),
  };
}
