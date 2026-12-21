import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { entityConfig, setAllEntities, updateEntity, withEntities } from '@ngrx/signals/entities';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { pipe, switchMap, tap } from 'rxjs';
import { ChatApi } from '../api/chat-api';
import { ChatRealtime, type ChatStreamItem } from '../realtime/chat-realtime';
import { compareRows, loadRows, type AgentRow } from './agent-row';
import { listChange } from './list-change';

export type { AgentRow } from './agent-row';

const rowConfig = entityConfig({ entity: {} as AgentRow, collection: 'row' });

interface ListState {
  readonly phase: 'idle' | 'loading' | 'ready' | 'failed';
  /** Error code of a failed load, for `errors.<code>`. */
  readonly failure: string | null;
}

/**
 * The agent list (spec §11.1): every agent with its container state, last message, backend
 * and running sub-agents, kept current by the realtime stream. Provided by the list page.
 */
export const AgentListStore = signalStore(
  withEntities(rowConfig),
  withState<ListState>({ phase: 'idle', failure: null }),
  withComputed(({ rowEntities }) => ({
    rows: computed(() => [...rowEntities()].sort(compareRows)),
    /** The server runs without a launcher: no container starts (spec §2.1). */
    containersUnavailable: computed(() =>
      rowEntities().some(({ chat }) => chat?.containersAvailable === false),
    ),
  })),
  withMethods((store, api = inject(ChatApi), realtime = inject(ChatRealtime)) => {
    let loading = false;
    let again = false;
    const load = async (): Promise<void> => {
      if (loading) {
        again = true;
        return;
      }
      loading = true;
      if (store.phase() === 'idle') patchState(store, { phase: 'loading' });
      const rows = await loadRows(api);
      if (rows.ok)
        patchState(store, setAllEntities(rows.value, rowConfig), { phase: 'ready', failure: null });
      else patchState(store, { phase: 'failed', failure: rows.code });
      loading = false;
      if (again) {
        again = false;
        await load();
      }
    };
    const apply = (item: ChatStreamItem) => {
      const change = listChange(store.rowEntityMap(), item);
      if (change.kind === 'reload') void load();
      else if (change.kind === 'row') {
        patchState(store, updateEntity({ id: change.id, changes: change.changes }, rowConfig));
      }
    };
    return {
      load,
      /** Follows the realtime stream while the store lives; the WebSocket opens with it. */
      listen: rxMethod<void>(pipe(switchMap(() => realtime.events$.pipe(tap(apply))))),
    };
  }),
);
