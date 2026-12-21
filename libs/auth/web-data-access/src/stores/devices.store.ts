import { inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { setAllEntities, withEntities } from '@ngrx/signals/entities';
import type { Device } from '@taube-bot/auth/contracts';
import { AuthApi } from '../api/auth-api';
import { SessionStore } from './session.store';

interface DevicesState {
  readonly loaded: boolean;
  readonly busy: boolean;
  /** Error code of the last failed sign-out, for `errors.<code>`. */
  readonly failure: string | null;
}

/**
 * The devices that hold a session (spec §11.4): list, sign one out, sign all out. Signing out
 * this device, alone or with "Alle abmelden", ends the session of the app as well.
 */
export const DevicesStore = signalStore(
  { providedIn: 'root' },
  withEntities<Device>(),
  withState<DevicesState>({ loaded: false, busy: false, failure: null }),
  withComputed(({ entities }) => ({ devices: entities })),
  withMethods((store, api = inject(AuthApi)) => ({
    async load(): Promise<void> {
      const devices = await api.listDevices();
      if (devices.ok) patchState(store, setAllEntities(devices.value), { loaded: true });
    },
  })),
  withMethods((store, api = inject(AuthApi), session = inject(SessionStore)) => ({
    async signOut(id: string): Promise<void> {
      if (store.busy()) return;
      patchState(store, { busy: true, failure: null });
      const outcome = await api.signOutDevice(id);
      if (!outcome.ok) patchState(store, { busy: false, failure: outcome.code });
      else if (store.entityMap()[id]?.current === true) session.expire();
      else await store.load();
      patchState(store, { busy: false });
    },
    async signOutAll(): Promise<void> {
      if (store.busy()) return;
      patchState(store, { busy: true, failure: null });
      const outcome = await api.signOutAllDevices();
      if (outcome.ok) session.expire();
      patchState(store, { busy: false, ...(outcome.ok ? {} : { failure: outcome.code }) });
    },
  })),
);
