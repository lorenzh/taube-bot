import type { WaitedSession } from '@taube-bot/platform/taube';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { ChatDependencies } from '../chat-dependencies';
import { WAIT_ATTEMPTS, WAIT_RETRY_DELAY_MS } from '../chat.constants';
import { sleep } from './sleep';

const FINISHED = new Set(['completed', 'failed', 'interrupted']);

export interface WaitCall {
  readonly agentId: AgentId;
  readonly sessionId: TaubeSessionId;
  readonly signal: AbortSignal;
}

/**
 * The run's record once Taube reports its end (`sessions wait --exact --include-result`), or
 * `undefined` when `signal` aborted or every attempt failed. A failed call is tried again
 * after a pause; `sessions wait` has no limit of its own, so the signal bounds it.
 */
export async function waitForEnd(
  deps: ChatDependencies,
  call: WaitCall,
): Promise<WaitedSession | undefined> {
  for (let attempt = 1; attempt <= WAIT_ATTEMPTS && !call.signal.aborted; attempt += 1) {
    const waited = await deps.taube.waitForSession(call);
    const record = waited.ok ? waited.value[0] : undefined;
    if (record !== undefined && FINISHED.has(record.status)) return record;
    if (call.signal.aborted) return undefined;
    deps.logger.warn('reading the end of a run failed', {
      agentId: call.agentId,
      attempt,
      code: waited.ok ? 'not-finished' : waited.code,
    });
    if (attempt < WAIT_ATTEMPTS) await sleep(deps.clock, WAIT_RETRY_DELAY_MS, call.signal);
  }
  return undefined;
}
