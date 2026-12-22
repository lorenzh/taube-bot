import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import {
  CreateAgentInput,
  DEFAULT_WORKING_MODE,
  type Agent,
  type SubagentTarget,
} from '@taube-bot/agents/contracts';
import { ChatApi } from '../api/chat-api';

type Draft = Pick<Agent, 'name' | 'instruction' | 'backend' | 'model' | 'effort' | 'workingMode'>;
interface State {
  draft: Draft;
  targets: SubagentTarget[];
  phase: 'loading' | 'ready' | 'saving' | 'saved';
  failure: string | null;
}

const initial: State = {
  draft: {
    name: '',
    instruction: '',
    backend: 'codex',
    model: null,
    effort: null,
    workingMode: DEFAULT_WORKING_MODE,
  },
  targets: [],
  phase: 'loading',
  failure: null,
};

function createInput({ model, effort, ...fields }: Draft, target: SubagentTarget | undefined) {
  if (!target) return null;
  if (model !== null && !target.models.includes(model)) return null;
  if (effort !== null && !target.efforts.includes(effort)) return null;
  const parsed = CreateAgentInput.safeParse({
    ...fields,
    ...(model !== null && { model }),
    ...(effort !== null && { effort }),
  });
  return parsed.success ? parsed.data : null;
}

export const AgentCreateStore = signalStore(
  withState(initial),
  withComputed((store) => ({
    target: computed(() => store.targets().find((row) => row.target === store.draft().backend)),
  })),
  withComputed((store) => ({
    _input: computed(() => createInput(store.draft(), store.target())),
  })),
  withComputed((store) => ({
    valid: computed(() => store.phase() === 'ready' && store._input() !== null),
  })),
  withMethods((store, api = inject(ChatApi)) => {
    let loading = false;
    return {
      async load() {
        if (loading || store.phase() === 'saving' || store.phase() === 'saved') return;
        loading = true;
        patchState(store, { phase: 'loading', failure: null });
        const result = await api.targets();
        loading = false;
        if (!result.ok) {
          patchState(store, { phase: 'ready', failure: result.code, targets: [] });
          return;
        }
        const targets = result.value;
        const backend =
          targets.find((row) => row.target === 'codex')?.target ?? targets[0]?.target ?? 'codex';
        const draft = { ...store.draft(), backend, model: null, effort: null };
        patchState(store, { phase: 'ready', targets, draft });
      },
      edit(fields: Partial<Draft>) {
        if (store.phase() !== 'ready') return;
        const draft = { ...store.draft(), ...fields };
        if (draft.backend !== store.draft().backend) {
          draft.model = null;
          draft.effort = null;
        }
        patchState(store, { draft, failure: store.targets().length ? null : store.failure() });
      },
    };
  }),
  withMethods((store, api = inject(ChatApi)) => ({
    async save(): Promise<Agent | null> {
      const input = store._input();
      if (!input || !store.valid()) return null;
      patchState(store, { phase: 'saving', failure: null });
      const result = await api.createAgent(input);
      if (!result.ok) {
        patchState(store, { phase: 'ready', failure: result.code });
        return null;
      }
      patchState(store, { phase: 'saved' });
      return result.value;
    },
  })),
);
