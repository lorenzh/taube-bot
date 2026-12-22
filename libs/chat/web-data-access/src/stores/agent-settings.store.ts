import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { Instruction, type Agent, type SubagentTarget } from '@taube-bot/agents/contracts';
import { AgentIdParam, CHAT_ERROR } from '@taube-bot/chat/contracts';
import { ChatApi } from '../api/chat-api';

type Settings = Pick<Agent, 'backend' | 'model' | 'effort' | 'workingMode' | 'instruction'>;
interface State {
  agent: Agent | null;
  draft: Settings | null;
  targets: SubagentTarget[];
  phase: 'loading' | 'ready' | 'confirm' | 'saving' | 'saved';
  failure: string | null;
}

const initial: State = { agent: null, draft: null, targets: [], phase: 'loading', failure: null };

function changes(agent: Agent | null, draft: Settings | null) {
  const patch: Partial<Settings> = {};
  if (!agent || !draft) return patch;
  if (agent.backend !== draft.backend) patch.backend = draft.backend;
  // The server clears both overrides on a backend switch, even when IDs overlap.
  if (patch.backend || agent.model !== draft.model) patch.model = draft.model;
  if (patch.backend || agent.effort !== draft.effort) patch.effort = draft.effort;
  if (agent.workingMode !== draft.workingMode) patch.workingMode = draft.workingMode;
  if (agent.instruction !== draft.instruction) patch.instruction = draft.instruction;
  return patch;
}

export const AgentSettingsStore = signalStore(
  withState(initial),
  withComputed((store) => ({
    patch: computed(() => changes(store.agent(), store.draft())),
    target: computed(() => store.targets().find((row) => row.target === store.draft()?.backend)),
  })),
  withComputed((store) => ({
    valid: computed(() => {
      const patch = store.patch();
      return (
        Object.keys(patch).length > 0 && Instruction.safeParse(patch.instruction ?? '').success
      );
    }),
  })),
  withMethods((store, api = inject(ChatApi)) => {
    let request = 0;
    return {
      async load(id: string) {
        const current = ++request;
        patchState(store, initial);
        const parsed = AgentIdParam.safeParse(id);
        if (!parsed.success) {
          patchState(store, { failure: CHAT_ERROR.agentNotFound });
          return;
        }
        const [agent, targets] = await Promise.all([api.agent(parsed.data), api.targets()]);
        if (current !== request) return;
        if (!agent.ok) patchState(store, { failure: agent.code });
        else if (!targets.ok) patchState(store, { failure: targets.code });
        else
          patchState(store, {
            agent: agent.value,
            draft: agent.value,
            targets: targets.value,
            phase: 'ready',
          });
      },
      edit(fields: Partial<Settings>) {
        const draft = store.draft();
        if (!draft || store.phase() === 'saving') return;
        if (fields.backend && fields.backend !== draft.backend) {
          fields = { backend: fields.backend, model: null, effort: null };
        }
        patchState(store, { draft: { ...draft, ...fields }, failure: null, phase: 'ready' });
      },
      cancel() {
        patchState(store, { phase: 'ready' });
      },
    };
  }),
  withMethods((store, api = inject(ChatApi)) => ({
    async save() {
      const agent = store.agent();
      const patch = store.patch();
      if (!agent || store.phase() === 'saving' || !store.valid()) return;
      if (
        store.phase() !== 'confirm' &&
        ('backend' in patch || 'model' in patch || 'effort' in patch)
      ) {
        patchState(store, { phase: 'confirm', failure: null });
        return;
      }
      patchState(store, { phase: 'saving', failure: null });
      const result = await api.updateAgent(agent.id, patch);
      if (store.agent() !== agent) return;
      if (result.ok)
        patchState(store, { agent: result.value, draft: result.value, phase: 'saved' });
      else patchState(store, { failure: result.code, phase: 'ready' });
    },
  })),
);
