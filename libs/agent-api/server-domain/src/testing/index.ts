// A fake world for the agent API's tests: the vault and audit of the caller, fakes for
// everything else. Synthetic data only; a spec imports it through
// `@taube-bot/agent-api/server-domain/testing`. It takes the vault from the spec (a spec may
// import `@taube-bot/vault/server-domain/testing`, a helper like this one may not).
import { TAUBE_AGENT_ID, type Agent } from '@taube-bot/agents/contracts';
import type { AgentsService } from '@taube-bot/agents/server-domain';
import type { QueryBundler } from '@taube-bot/audit/server-domain';
import type { ChatPage } from '@taube-bot/chat/contracts';
import { createLogger, type ManualClock } from '@taube-bot/platform/server-kit';
import type { QueueEntry } from '@taube-bot/queue/contracts';
import type { ContainerStatus } from '@taube-bot/runtime/contracts';
import { AgentId, err, ok, RequestId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { VaultRunner, VaultService } from '@taube-bot/vault/server-domain';
import { createAgentApiService, type AgentApiService } from '../agent-api-service';
import type { AgentNotification } from '../agent-api-dependencies';
import type { EndedTurn } from '../end-of-turn';

export const TAUBE = AgentId.parse(TAUBE_AGENT_ID);
export const RESEARCH = AgentId.parse('research');
export const MAIL = AgentId.parse('mail');

const NOW = '2026-03-01T10:00:00.000Z';

/** What of the vault's test world the agent API needs: `createTestVault()` fits. */
export interface TestWorld {
  readonly vault: VaultService;
  /** `vault run`; without one every run answers `vault.key-missing`. */
  readonly vaultRunner?: VaultRunner;
  readonly queries: QueryBundler;
  readonly clock: ManualClock;
}

export interface TestAgentApi<World extends TestWorld> {
  readonly service: AgentApiService;
  readonly world: World;
  readonly notifications: AgentNotification[];
  /** Pages `ChatService.page` answers, by agent. */
  readonly chatPages: Map<AgentId, ChatPage>;
  readonly states: Map<AgentId, ContainerStatus>;
  /** The token the fake container control accepts for an agent. */
  tokenOf(agentId: AgentId): string;
  /** After this the control does not know the agent's token any more. */
  revoke(agentId: AgentId): void;
  /** The queue entry of a running turn, as the queue shows a `sent` entry. */
  startTurn(agentId: AgentId, requestId?: string, session?: string): EndedTurn;
  /** The queue closes the entry. */
  endTurn(turn: EndedTurn): void;
}

const agentRecord = (id: AgentId, name: string): Agent => ({
  id,
  name,
  backend: 'claude',
  model: null,
  effort: null,
  workingMode: 'orchestrator',
  idleMinutes: null,
  instruction: '',
  setupScript: '',
  setupScriptState: 'ok',
  createdAt: NOW,
  updatedAt: NOW,
  lastActivityAt: null,
});

const sentEntry = (turn: EndedTurn): QueueEntry => ({
  requestId: turn.requestId,
  agentId: turn.agentId,
  kind: 'message',
  content: 'synthetic prompt',
  status: 'sent',
  feedbackSession: null,
  taubeSessionId: turn.taubeSessionId,
  dueAt: NOW,
  createdAt: NOW,
  updatedAt: NOW,
});

function agentsPort(agents: readonly Agent[]): Pick<AgentsService, 'list' | 'get'> {
  return {
    list: () => [...agents],
    get: (id) => {
      const agent = agents.find((candidate) => candidate.id === id);
      return agent === undefined ? err('agents.not-found') : ok(agent);
    },
  };
}

/** `sent` is what `QueueService.listSent` answers: the turns that run. */
function turnControl(sent: QueueEntry[], service: AgentApiService) {
  return {
    startTurn(agentId: AgentId, requestId = 'req-1', session = `session-${agentId}`): EndedTurn {
      const turn = {
        agentId,
        requestId: RequestId.parse(requestId),
        taubeSessionId: TaubeSessionId.parse(session),
      };
      sent.push(sentEntry(turn));
      return turn;
    },
    endTurn(turn: EndedTurn): void {
      sent.splice(0, sent.length, ...sent.filter((entry) => entry.requestId !== turn.requestId));
      service.onTurnEnded(turn);
    },
  };
}

function fakePorts(world: TestWorld, agents: readonly Agent[]) {
  return {
    agents: agentsPort(agents),
    vault: world.vault.agent,
    vaultRunner: world.vaultRunner,
    queries: world.queries,
    clock: world.clock,
    logger: createLogger({ level: 'error', clock: world.clock, write: () => undefined }),
  };
}

/** The agents `taube`, `research` and `mail`; the vault of `world` knows the last two. */
export function createTestAgentApi<World extends TestWorld>(world: World): TestAgentApi<World> {
  const agents = [
    agentRecord(TAUBE, 'Taube'),
    agentRecord(RESEARCH, 'Research'),
    agentRecord(MAIL, 'Mail'),
  ];
  const tokens = new Map(agents.map(({ id }) => [`token-${id}`, id]));
  const sent: QueueEntry[] = [];
  const notifications: AgentNotification[] = [];
  const chatPages = new Map<AgentId, ChatPage>();
  const states = new Map<AgentId, ContainerStatus>();
  const service = createAgentApiService({
    submitProposal: () => ({ id: 1, message: 'Proposal #1 awaits confirmation' }),
    ...fakePorts(world, agents),
    verifyToken: (token) => tokens.get(token),
    chat: { page: (id) => chatPages.get(id) ?? { messages: [], nextBefore: null } },
    queue: { listSent: () => sent },
    statusOf: (id) => states.get(id) ?? { state: 'stopped' },
    notify: (notification) => void notifications.push(notification),
  });
  return {
    service,
    world,
    notifications,
    chatPages,
    states,
    tokenOf: (agentId) => `token-${agentId}`,
    revoke: (agentId) => void tokens.delete(`token-${agentId}`),
    ...turnControl(sent, service),
  };
}
