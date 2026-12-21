import type { LocalTaube } from '@taube-bot/platform/taube-testing';
import { AgentId, RequestId, type TaubeSessionId } from '@taube-bot/shared/contracts';
import { randomUUID } from 'node:crypto';
import type { ChatTaube } from '../chat-dependencies';
import { createFakeTaube } from '../testing/fake-taube';
import { RUNNING_PROMPT } from './real-helpers';

/**
 * One side of the comparison between the fake and the real Taube: the chat's Taube calls,
 * and how a test brings a run into a state.
 */
export interface Driver {
  readonly taube: ChatTaube;
  readonly agentId: AgentId;
  /** A run that keeps running until it is stopped or killed. */
  running(requestId: RequestId): Promise<TaubeSessionId>;
  /** A run that completed with the echo answer `test-acp: <prompt>`. */
  completed(requestId: RequestId, prompt: string): Promise<TaubeSessionId>;
  /** The run's runner dies, as in a hard container stop. */
  killRunner(sessionId: TaubeSessionId): Promise<void>;
}

export const newRequestId = () => RequestId.parse(randomUUID());

const CODEX = { backend: 'codex' } as const;

function receiptId(receipt: Awaited<ReturnType<ChatTaube['dispatchNew']>>): TaubeSessionId {
  if (!receipt.ok) throw new Error(`dispatch failed: ${JSON.stringify(receipt)}`);
  return receipt.value.sessionId;
}

/** The fake, with an adapter that cannot load sessions, like `taube-test-acp`. */
export function fakeDriver(): Driver {
  const fake = createFakeTaube({ loadFails: true });
  const agentId = AgentId.parse('research');
  const dispatch = async (requestId: RequestId, prompt: string) =>
    receiptId(await fake.taube.dispatchNew({ agentId, target: CODEX, requestId, prompt }));
  return {
    taube: fake.taube,
    agentId,
    running: (requestId) => dispatch(requestId, RUNNING_PROMPT),
    async completed(requestId, prompt) {
      const sessionId = await dispatch(requestId, prompt);
      fake.say(sessionId, `test-acp: ${prompt}`);
      fake.finish(sessionId);
      return sessionId;
    },
    killRunner: async (sessionId) => fake.killRunner(sessionId),
  };
}

let containers = 0;

/** The real Taube in a fresh container of its own, so a hard stop hits only its runs. */
export function realDriver(local: LocalTaube): Driver {
  containers += 1;
  const agentId = AgentId.parse(`parity-${containers}`);
  const dispatch = async (requestId: RequestId, prompt: string, scenario?: string) => {
    local.route(scenario);
    const receipt = await local.client.dispatchNew({ agentId, target: CODEX, requestId, prompt });
    local.route();
    return receiptId(receipt);
  };
  return {
    taube: local.client,
    agentId,
    running: (requestId) => dispatch(requestId, RUNNING_PROMPT, 'stuck'),
    async completed(requestId, prompt) {
      const sessionId = await dispatch(requestId, prompt);
      await local.client.waitForSession({ agentId, sessionId });
      return sessionId;
    },
    killRunner: () => local.killContainer(agentId),
  };
}
