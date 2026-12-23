import { summaryFor, chatWidth } from './live-state';
import { inject, effect, computed } from '@angular/core';
import { signalStore, withState, withMethods, patchState, withHooks } from '@ngrx/signals';
import {
  LiveApi,
  ChatStore,
  type LiveSettings,
  type Activity,
} from '@taube-bot/chat/web-data-access';

export interface StopTarget {
  id: string;
  startId: number;
}

const initial = {
  container: null as StopTarget | null,
  open: false,
  width: 50,
  summary: null as ReturnType<typeof summaryFor>,
  watch: false,
  expanded: false,
  phase: 'loading' as 'loading' | 'locked' | 'stopped' | 'unconfirmed' | 'ready' | 'failed',
  busy: false,
  error: false,
  settings: null as LiveSettings | null,
  activity: null as Activity | null,
  activityError: false,
  revision: 0,
};
type State = typeof initial;
type Update = (state: Partial<State>) => void;

function inactivePhase(stopState: 'pending' | 'failed' | undefined) {
  if (stopState === 'pending') return 'loading';
  return stopState === 'failed' ? 'unconfirmed' : 'stopped';
}

async function refresh(
  api: LiveApi,
  id: string,
  signal: AbortSignal,
  { set, watch }: { set: Update; watch: boolean | null },
) {
  const { authorized, running, startId, stopState } = await api.status(id, signal);
  signal.throwIfAborted();
  if (!authorized) {
    set({ phase: 'locked', activity: null });
    return;
  }
  if (watch === null) {
    set({ activity: null });
    return;
  }
  if (!running) {
    const phase = inactivePhase(stopState);
    set({ phase, container: null, activity: null });
    return;
  }
  const settings = await api.settings(id, signal);
  signal.throwIfAborted();
  set({
    phase: 'ready',
    settings,
    container: Number.isSafeInteger(startId) && startId !== null ? { id, startId } : null,
  });
  try {
    const activity = await api.activity(id, signal, watch);
    if (!signal.aborted) set({ activity, activityError: false });
  } catch {
    if (!signal.aborted) set({ activity: null, activityError: true });
  }
}

function poll(api: LiveApi, id: string, watch: boolean | null, set: Update) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;
  async function tick() {
    try {
      await refresh(api, id, signal, { set, watch });
    } catch {
      if (!signal.aborted) set({ phase: 'failed', activity: null });
    }
    if (!signal.aborted) timer = setTimeout(() => void tick(), 3000);
  }
  void tick();
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}

export const LiveStore = signalStore(
  withState(initial),
  withMethods((store) => ({
    resize(value: number) {
      patchState(store, { width: chatWidth(value) });
    },
    watchActivity(watch: boolean) {
      patchState(store, (state) => ({
        watch,
        activity:
          watch || !state.activity
            ? state.activity
            : { requestId: state.activity.requestId, tools: state.activity.tools },
      }));
    },
  })),
  withMethods((store) => {
    let current: AbortController | undefined;
    return {
      toggle(open: boolean) {
        current?.abort();
        patchState(store, { open, expanded: false, busy: false, error: false, phase: 'loading' });
      },
      reset() {
        current?.abort();
        patchState(store, initial);
      },
      expand() {
        patchState(store, { expanded: !store.expanded() });
      },
      _matches(target: StopTarget, id: string | undefined) {
        const current = store.container();
        return (
          store.open() &&
          store.phase() === 'ready' &&
          !store.busy() &&
          target.id === id &&
          target.id === current?.id &&
          target.startId === current.startId
        );
      },
      _begin() {
        current = new AbortController();
        patchState(store, { busy: true, error: false });
        return current.signal;
      },
    };
  }),
  withMethods((store, api = inject(LiveApi), chat = inject(ChatStore)) => ({
    async stop(target: StopTarget) {
      if (!store._matches(target, chat.agent()?.id)) return 'changed';
      const signal = store._begin();
      try {
        const result = await api.stop(target.id, target.startId, signal);
        if (!signal.aborted && (result === 'stopped' || result === 'locked')) {
          patchState(store, { phase: result, container: null, activity: null, summary: null });
        }
        return result;
      } catch {
        return 'failed';
      } finally {
        if (!signal.aborted) patchState(store, { busy: false, revision: store.revision() + 1 });
      }
    },
    async proceed() {
      const id = chat.agent()?.id;
      if (!id || store.busy()) return;
      const signal = store._begin();
      try {
        if (store.phase() === 'locked') await api.unlock(signal);
        if (['stopped', 'unconfirmed'].includes(store.phase())) await api.start(id, signal);
        if (!signal.aborted)
          patchState(store, { phase: 'loading', revision: store.revision() + 1 });
      } catch {
        if (!signal.aborted) patchState(store, { error: true });
      } finally {
        if (!signal.aborted) patchState(store, { busy: false });
      }
    },
  })),
  withHooks((store, api = inject(LiveApi), chat = inject(ChatStore)) => ({
    onInit() {
      const cached = computed(() => !!store.summary()?.requestId);
      effect((cleanup) => {
        const id = chat.agent()?.id;
        store.revision();
        const active = store.open() || !!chat.runningRequestId();
        if (!id || store.busy() || !(active || cached())) return;
        cleanup(
          poll(api, id, active ? store.open() && store.watch() : null, (state) =>
            patchState(store, (old) => ({ ...state, summary: summaryFor(old.summary, state) })),
          ),
        );
      });
    },
    onDestroy() {
      store.reset();
    },
  })),
);
