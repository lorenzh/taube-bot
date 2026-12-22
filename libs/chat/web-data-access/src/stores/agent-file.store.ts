import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { type Agent, Instruction, SetupScript } from '@taube-bot/agents/contracts';
import { AgentIdParam, CHAT_ERROR } from '@taube-bot/chat/contracts';
import { ChatApi } from '../api/chat-api';

type Field = 'instruction' | 'setupScript';
interface State {
  agent: Agent | null;
  field: Field;
  text: string;
  phase: 'loading' | 'ready' | 'saving' | 'saved' | 'failed';
  failure: string | null;
  conflict: boolean;
}

const initial: State = {
  agent: null,
  field: 'instruction',
  text: '',
  phase: 'loading',
  failure: null,
  conflict: false,
};

function changed(before: Agent, after: Agent, field: Field) {
  return (
    before[field] !== after[field] ||
    (field === 'setupScript' && before.setupScriptState !== after.setupScriptState)
  );
}

export const AgentFileStore = signalStore(
  withState(initial),
  withComputed((store) => ({
    dirty: computed(() => {
      const agent = store.agent();
      return !!agent && store.text() !== agent[store.field()];
    }),
    valid: computed(() => {
      const schema = store.field() === 'instruction' ? Instruction : SetupScript;
      return schema.safeParse(store.text()).success;
    }),
    blocked: computed(() => {
      const agent = store.agent();
      return !!agent && store.field() === 'setupScript' && agent.setupScriptState !== 'ok';
    }),
  })),
  withMethods((store, api = inject(ChatApi)) => {
    let request = 0;
    return {
      async load(id: string, field: Field) {
        const current = ++request;
        patchState(store, { ...initial, field });
        const parsed = AgentIdParam.safeParse(id);
        if (!parsed.success) {
          patchState(store, { phase: 'failed', failure: CHAT_ERROR.agentNotFound });
          return;
        }
        const result = await api.agent(parsed.data);
        if (current !== request) return;
        if (!result.ok) patchState(store, { phase: 'failed', failure: result.code });
        else patchState(store, { agent: result.value, text: result.value[field], phase: 'ready' });
      },
      edit(text: string) {
        if (!store.agent() || store.phase() === 'saving' || store.blocked()) return;
        patchState(store, { text, failure: null, phase: 'ready' });
      },
    };
  }),
  withComputed((store) => ({
    _canSave: computed(
      () =>
        store.phase() !== 'saving' &&
        !store.blocked() &&
        !store.conflict() &&
        store.dirty() &&
        store.valid(),
    ),
  })),
  withMethods((store, api = inject(ChatApi)) => ({
    async save() {
      const agent = store.agent();
      const field = store.field();
      if (!agent || !store._canSave()) return;
      patchState(store, { phase: 'saving', failure: null });
      const latest = await api.agent(agent.id);
      if (store.agent() !== agent) return;
      if (!latest.ok) {
        patchState(store, { phase: 'ready', failure: latest.code });
        return;
      }
      if (changed(agent, latest.value, field)) {
        patchState(store, { phase: 'ready', conflict: true });
        return;
      }
      const result = await api.updateAgent(agent.id, { [field]: store.text() });
      if (store.agent() !== agent) return;
      if (!result.ok) patchState(store, { phase: 'ready', failure: result.code });
      else patchState(store, { agent: result.value, text: result.value[field], phase: 'saved' });
    },
  })),
);
