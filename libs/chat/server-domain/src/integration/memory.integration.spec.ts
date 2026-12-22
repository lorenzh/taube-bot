import { afterAll, beforeAll, expect, it } from 'bun:test';
import { startLocalTaube, type LocalTaube } from '@taube-bot/platform/taube-testing';
import type { DispatchTarget } from '@taube-bot/platform/taube';
import { AgentId } from '@taube-bot/shared/contracts';
import { newRequestId } from './parity-drivers';

let local: LocalTaube;
const agentId = AgentId.parse('test-mcp');
const prompt = 'Synthetic prompt';
// The test adapter only advertises load and resume when it sees a scripted tool call.
// Each fresh adapter serves just step one. The second step enables the capability.
const steps = [
  { prompt, text: 'OK' },
  { prompt: 'unused', text: 'unused', toolCalls: [{ name: 'brief' }] },
];
beforeAll(async () => {
  local = await startLocalTaube({
    scenarios: {
      load: { steps, sessionEntryPoint: 'load' },
      resume: { steps, sessionEntryPoint: 'resume' },
      reject: { steps, rejectMcp: true },
    },
  });
});
afterAll(() => local.close());

const targets: DispatchTarget[] = [
  { backend: 'codex' },
  { backend: 'claude' },
  { backend: 'grok', sessionMode: 'test' },
];

async function start(target: DispatchTarget, memoryTools = true, skillTools = false) {
  const receipt = await local.client.dispatchNew({
    agentId,
    target,
    requestId: newRequestId(),
    prompt,
    memoryTools,
    skillTools,
  });
  if (!receipt.ok) throw Error(receipt.code);
  const { sessionId } = receipt.value;
  const result = await local.client.waitForSession({ agentId, sessionId });
  if (!result.ok) throw Error(result.code);
  return { result: result.value[0], sessionId };
}
for (const [index, target] of targets.entries()) {
  it(
    'registers stdio memory and skills tools with the real CLI and a synthetic ACP adapter for ' +
      target.backend,
    async () => {
      local.route(index === 0 ? 'resume' : 'load');
      const first = await start(target, true, true);
      expect(first.result?.status).toBe('completed');
      const next = await local.client.dispatchFollowUp({
        agentId,
        sessionId: first.sessionId,
        requestId: newRequestId(),
        prompt,
      });
      if (!next.ok) throw Error(next.code);
      const result = await local.client.waitForSession({
        agentId,
        sessionId: next.value.sessionId,
      });
      expect(result).toMatchObject({ ok: true, value: [{ status: 'completed' }] });
    },
    20000,
  );
}
it('detects adapter refusal and supports a separate CLI-only dispatch', async () => {
  local.route('reject');
  const first = await start({ backend: 'codex' });
  expect(first.result?.failure?.code).toBe('mcp_registration_failed');
  const skills = await start({ backend: 'codex' }, false, true);
  expect(skills.result?.failure?.code).toBe('mcp_registration_failed');
  const next = await start({ backend: 'codex' }, false);
  expect(next.result?.status).toBe('completed');
}, 20000);
