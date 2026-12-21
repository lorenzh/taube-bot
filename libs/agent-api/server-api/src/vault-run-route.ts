import {
  AGENT_API_LIMITS,
  AGENT_API_PATH,
  AGENT_API_STREAM_CONTENT_TYPE,
} from '@taube-bot/agent-api/contracts';
import type { AgentApiService } from '@taube-bot/agent-api/server-domain';
import { VaultRunInput, type VaultRunFrame } from '@taube-bot/vault/contracts';
import type { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { tooLarge } from './error-status';
import { answer, readBody, type AgentApiEnv } from './route-helpers';

/**
 * The frames as NDJSON. The run goes on without a reader: when `ta` leaves, the stream is
 * cancelled, `leave` aborts and the runner kills the program and writes "finished".
 */
function ndjson(frames: AsyncIterable<VaultRunFrame>, leave: AbortController): Response {
  const encoder = new TextEncoder();
  const iterator = frames[Symbol.asyncIterator]();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done === true) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
    },
    cancel: () => leave.abort(),
  });
  return new Response(body, { headers: { 'Content-Type': AGENT_API_STREAM_CONTENT_TYPE } });
}

/**
 * `POST /vault-run` (`ta vault run`, spec §5.3): a refusal is a `{error, code}` answer; a
 * started run answers 200 with masked output and one last `exit` or `error` frame. The body
 * names variables and fields, never a value; the answer carries no value either.
 */
export function addVaultRunRoute(routes: Hono<AgentApiEnv>, service: AgentApiService): void {
  const limit = bodyLimit({ maxSize: AGENT_API_LIMITS.vaultRunBodyBytes, onError: tooLarge });
  routes.post(AGENT_API_PATH.vaultRun, limit, async (c) => {
    const input = await readBody(c, VaultRunInput);
    if (!input.ok) return answer(c, input);
    const leave = new AbortController();
    const { signal } = c.req.raw;
    signal.addEventListener('abort', () => leave.abort(), { once: true });
    if (signal.aborted) leave.abort();
    const run = await service.vaultRun(c.get('agentId'), input.value, leave.signal);
    return run.ok ? ndjson(run.value.frames, leave) : answer(c, run);
  });
}
