import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { setAllEntities, withEntities } from '@ngrx/signals/entities';
import type { Passkey } from '@taube-bot/auth/contracts';
import type { Result } from '@taube-bot/shared/contracts';
import { AuthApi } from '../api/auth-api';
import { PasskeyCeremonies } from '../ceremony/passkey-ceremonies';

interface PasskeysState {
  readonly loaded: boolean;
  /** A change is running; the page disables its buttons. */
  readonly busy: boolean;
  /** Error code of the last failed change, for `errors.<code>`. */
  readonly failure: string | null;
}

/** The server refuses to remove the last passkey (spec §11.4); the list says so beforehand. */
const MIN_PASSKEYS_TO_REMOVE = 2;

/**
 * The passkeys of the owner and their changes (spec §11.4): add from a signed-in session,
 * rename, remove. The list is read again after each change, so the server's rules decide.
 */
export const PasskeysStore = signalStore(
  { providedIn: 'root' },
  withEntities<Passkey>(),
  withState<PasskeysState>({ loaded: false, busy: false, failure: null }),
  withComputed(({ entities, loaded }) => ({
    passkeys: entities,
    removable: computed(() => entities().length >= MIN_PASSKEYS_TO_REMOVE),
    recommendSecond: computed(() => loaded() && entities().length === 1),
  })),
  withMethods((store, api = inject(AuthApi)) => ({
    async load(): Promise<void> {
      const passkeys = await api.listPasskeys();
      if (passkeys.ok) patchState(store, setAllEntities(passkeys.value), { loaded: true });
    },
  })),
  withMethods((store, api = inject(AuthApi), ceremonies = inject(PasskeyCeremonies)) => {
    /** Runs a change; the list is read again on success, the code kept on failure. */
    const change = async (action: () => Promise<Result<unknown, string>>): Promise<void> => {
      if (store.busy()) return; // a second change would race the first one's reload
      patchState(store, { busy: true, failure: null });
      const outcome = await action();
      if (outcome.ok) await store.load();
      patchState(store, { busy: false, ...(outcome.ok ? {} : { failure: outcome.code }) });
    };
    return {
      add: (name: string) => change(() => ceremonies.register({ name, createSession: false })),
      rename: (id: string, name: string) => change(() => api.renamePasskey(id, name)),
      remove: (id: string) => change(() => api.removePasskey(id)),
    };
  }),
);
