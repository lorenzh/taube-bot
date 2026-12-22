import { summaryFor, chatWidth } from './live-state';
import { inject, effect, computed } from '@angular/core';
import { signalStore, withState, withMethods, patchState, withHooks } from '@ngrx/signals';
import {
  LiveApi,
  ChatStore,
  type LiveSettings,
  type Activity,
} from '@taube-bot/chat/web-data-access';

const initial = {
  open: false,
  width: 50,
  summary: null as ReturnType<typeof summaryFor>,
  watch: false,
  expanded: false,
  phase: 'loading' as 'loading' | 'locked' | 'stopped' | 'ready' | 'failed',
  busy: false,
  error: false,
  settings: null as LiveSettings | null,
  activity: null as Activity | null,
  activityError: false,
  revision: 0,
};
type State = typeof initial;
type Update = (state: Partial<State>) => void;

async function refresh(
  api: LiveApi,
  id: string,
  signal: AbortSignal,
  { set, watch }: { set: Update; watch: boolean | null },
) {
  const { authorized, running } = await api.status(id, signal);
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
    set({ phase: 'stopped', activity: null });
    return;
  }
  const settings = await api.settings(id, signal);
  signal.throwIfAborted();
  set({ phase: 'ready', settings });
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
  withMethods((store, api = inject(LiveApi), chat = inject(ChatStore)) => {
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
      async proceed() {
        const id = chat.agent()?.id;
        if (!id || store.busy()) return;
        current = new AbortController();
        const { signal } = current;
        patchState(store, { busy: true, error: false });
        try {
          if (store.phase() === 'locked') await api.unlock(signal);
          if (store.phase() === 'stopped') await api.start(id, signal);
          if (!signal.aborted)
            patchState(store, { phase: 'loading', revision: store.revision() + 1 });
        } catch {
          if (!signal.aborted) patchState(store, { error: true });
        } finally {
          if (!signal.aborted) patchState(store, { busy: false });
        }
      },
    };
  }),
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
