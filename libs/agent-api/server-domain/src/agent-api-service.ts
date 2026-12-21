import type { ProposalChange, ProposalReceipt } from '@taube-bot/agents/contracts';
import { ok } from '@taube-bot/shared/contracts';
import type {
  AgentListResult,
  AGENT_API_ERROR,
  ChatHistoryQuery,
  ChatHistoryResult,
  NotifyInput,
  NotifyResult,
} from '@taube-bot/agent-api/contracts';
import type { AgentId, Result } from '@taube-bot/shared/contracts';
import type { VaultRunInput } from '@taube-bot/vault/contracts';
import type { AgentApiDependencies } from './agent-api-dependencies';
import { authenticate } from './authenticate';
import { flushEndedTurn, type EndedTurn } from './end-of-turn';
import { notifyUser } from './notify';
import { createNotifyLimiter } from './notify-limiter';
import { chatHistory, listAgents, requireTaube } from './taube-commands';
import { createAgentVaultApi, type AgentVaultApi } from './vault-commands';
import { runInVault, type VaultRunAnswer } from './vault-run';

type Code<Key extends keyof typeof AGENT_API_ERROR> = (typeof AGENT_API_ERROR)[Key];

/** What the agent API's routes call (spec §4.2). `caller` is the agent the token names. */
export interface AgentApiService {
  /** The agent of an `Authorization` header, or `unauthorized`. */
  authenticate(header: string | undefined): Result<AgentId, Code<'unauthorized'>>;
  notify(caller: AgentId, input: NotifyInput): Result<NotifyResult, Code<'notifyLimit'>>;
  readonly vault: AgentVaultApi;
  /** `ta vault run` (spec §5.3): checks, starts and streams; `signal` aborts when `ta` leaves. */
  vaultRun(caller: AgentId, input: VaultRunInput, signal: AbortSignal): Promise<VaultRunAnswer>;
  /** `forbidden` unless the caller is Taube; for a route to ask before it reads its input. */
  requireTaube(caller: AgentId): Result<undefined, Code<'forbidden'>>;
  /** Taube only: every other caller gets `forbidden`. */
  listAgents(caller: AgentId): Result<AgentListResult, Code<'forbidden'>>;
  chatHistory(
    caller: AgentId,
    agentId: AgentId,
    query: ChatHistoryQuery,
  ): Result<ChatHistoryResult, Code<'forbidden'>>;
  /** `ta agents create|update|delete`, `ta global …`: Taube only. */
  proposeChange(
    caller: AgentId,
    change: ProposalChange,
  ): Result<ProposalReceipt, Code<'forbidden'>>;
  /** The server closed a queue entry: writes the turn's bundled vault calls to the audit. */
  onTurnEnded(turn: EndedTurn): void;
  /** Hook for the agents domain's `onDelete`: the agent's notification count goes. */
  onAgentDeleted(agentId: AgentId): void;
}

export function createAgentApiService(deps: AgentApiDependencies): AgentApiService {
  const limiter = createNotifyLimiter(deps.clock);
  return {
    authenticate: (header) => authenticate(deps, header),
    notify: (caller, input) => notifyUser(deps, limiter, caller, input),
    vault: createAgentVaultApi(deps),
    vaultRun: (caller, input, signal) => runInVault(deps, caller, input, signal),
    requireTaube,
    listAgents: (caller) => listAgents(deps, caller),
    chatHistory: (caller, agentId, query) => chatHistory(deps, caller, agentId, query),
    proposeChange(caller, change) {
      const allowed = requireTaube(caller);
      return allowed.ok ? ok(deps.submitProposal(change)) : allowed;
    },
    onTurnEnded: (turn) => flushEndedTurn(deps, turn),
    onAgentDeleted: (agentId) => limiter.forget(agentId),
  };
}
