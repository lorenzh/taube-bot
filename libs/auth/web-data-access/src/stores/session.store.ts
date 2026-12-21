import { inject } from '@angular/core';
import {
  patchState,
  signalStore,
  type WritableStateSource,
  withMethods,
  withState,
} from '@ngrx/signals';
import type { Result } from '@taube-bot/shared/contracts';
import { AuthApi } from '../api/auth-api';
import { PasskeyCeremonies } from '../ceremony/passkey-ceremonies';

/** `unknown` until the first check; then whether this device holds a valid session cookie. */
export type SessionStatus = 'unknown' | 'signed-in' | 'signed-out';

interface SessionState {
  readonly status: SessionStatus;
  /** True while no passkey exists, so the app asks for the setup (spec §11.4). `null` before it is known. */
  readonly setupRequired: boolean | null;
  /** A passkey ceremony is running. */
  readonly busy: boolean;
  /** Error code of the last failed ceremony, for `errors.<code>`. */
  readonly failure: string | null;
}

const INITIAL: SessionState = {
  status: 'unknown',
  setupRequired: null,
  busy: false,
  failure: null,
};

export interface OwnerSetup {
  readonly setupToken: string;
  readonly name: string;
}

/** Ends a ceremony: signed in on success, the failure code otherwise. */
function finishCeremony(
  store: WritableStateSource<SessionState>,
  outcome: Result<void, string>,
  signedIn: Partial<SessionState> = {},
): void {
  patchState(
    store,
    outcome.ok
      ? { ...signedIn, status: 'signed-in', busy: false, failure: null }
      : { busy: false, failure: outcome.code },
  );
}

/**
 * Whether this device is signed in, and the passkey sign-in and first-owner setup that
 * change it (spec §11.4). Guards and the pages read it; nothing else talks to the ceremonies.
 */
export const SessionStore = signalStore(
  { providedIn: 'root' },
  withState(INITIAL),
  withMethods((store, api = inject(AuthApi), ceremonies = inject(PasskeyCeremonies)) => ({
    async check(): Promise<void> {
      const session = await api.hasSession();
      patchState(store, { status: session.ok && session.value ? 'signed-in' : 'signed-out' });
    },
    async loadSetupStatus(): Promise<void> {
      const status = await api.setupStatus();
      if (status.ok) patchState(store, { setupRequired: status.value.setupRequired });
    },
    /** The server ended the session, or this device signed itself out. */
    expire(): void {
      patchState(store, { status: 'signed-out' });
    },
    async signIn(): Promise<void> {
      if (store.busy()) return;
      patchState(store, { busy: true, failure: null });
      finishCeremony(store, await ceremonies.signIn());
    },
    async registerOwner({ setupToken, name }: OwnerSetup): Promise<void> {
      if (store.busy()) return;
      patchState(store, { busy: true, failure: null });
      const outcome = await ceremonies.register({ name, setupToken, createSession: true });
      finishCeremony(store, outcome, { setupRequired: false });
    },
  })),
);
