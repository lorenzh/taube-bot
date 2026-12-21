import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import type {
  ServerSettingsChange,
  ServerSettingsView,
  SettingsChanged,
} from '@taube-bot/settings/contracts';
import { mergeChanged, mergeView } from './merge-view';
import { budgetFailure, largestMemoryMib } from './memory-budget';
import { ServerSettingsApi } from './server-settings.api';

interface ServerSettingsState {
  /** The last answer of the server; `null` until the first load or event. */
  readonly view: ServerSettingsView | null;
  /** The first load worked, so `view` holds the host memory too. */
  readonly loaded: boolean;
  readonly loading: boolean;
  /** Changes sent and not yet answered. */
  readonly pending: number;
  /** Error code of the last failed load or save, for `errors.<code>`; cleared by the next success. */
  readonly failure: string | null;
  /** Counts the changes that were not saved; a field shows the stored value again at each. */
  readonly refusals: number;
  /** A live connection to the server and a network: the area is editable only then (E73). */
  readonly connected: boolean;
}

/**
 * The server settings on this device (spec §11.3). Reading is always possible once one load
 * worked; changing needs `editable`: without a connection the area is read-only. Every saved
 * change of any device arrives as `settings.changed` (`ServerSettingsLive`).
 */
export const ServerSettingsStore = signalStore(
  { providedIn: 'root' },
  withState<ServerSettingsState>({
    view: null,
    loaded: false,
    loading: false,
    pending: 0,
    failure: null,
    refusals: 0,
    connected: false,
  }),
  withComputed((store) => {
    const settings = computed(() => store.view()?.settings ?? null);
    const memTotalBytes = computed(() => store.view()?.host?.memTotalBytes ?? null);
    return {
      settings,
      memTotalBytes,
      saving: computed(() => store.pending() > 0),
      editable: computed(() => store.connected() && store.loaded()),
      /** The largest memory per container that fits `maxRunning` containers, in MiB; `null` if none. */
      largestMemoryMib: computed(() => largestMemoryMib(settings(), memTotalBytes())),
    };
  }),
  withMethods((store) => ({
    setConnected(connected: boolean): void {
      patchState(store, { connected });
    },
    /** A `settings.changed` event of the server; an older revision than known is ignored. */
    applyChanged(changed: SettingsChanged): void {
      patchState(store, { view: mergeChanged(store.view(), changed) });
    },
  })),
  withMethods((store, api = inject(ServerSettingsApi)) => ({
    async load(): Promise<void> {
      patchState(store, { loading: true });
      const answer = await api.load();
      patchState(
        store,
        answer.ok
          ? {
              view: mergeView(store.view(), answer.value),
              loaded: true,
              loading: false,
              failure: null,
            }
          : { loading: false, failure: answer.code },
      );
    },
    /**
     * Sends a change. A change of `maxRunning` or the memory is checked against the budget here
     * first when the host memory is known, so the page answers at once; the server checks again.
     * Resolves to whether the server saved it; the cause of a failure is in `failure`.
     */
    async save(change: ServerSettingsChange): Promise<boolean> {
      const refused = budgetFailure(store.settings(), store.memTotalBytes(), change);
      if (refused !== null) {
        patchState(store, { failure: refused, refusals: store.refusals() + 1 });
        return false;
      }
      patchState(store, { pending: store.pending() + 1, failure: null });
      const answer = await api.save(change);
      patchState(
        store,
        answer.ok
          ? { view: mergeView(store.view(), answer.value), pending: store.pending() - 1 }
          : { failure: answer.code, refusals: store.refusals() + 1, pending: store.pending() - 1 },
      );
      return answer.ok;
    },
  })),
);
