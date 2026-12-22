import type { LiveActivity } from '@taube-bot/chat/contracts';
import type { AgentId, RequestId } from '@taube-bot/shared/contracts';

interface Reading {
  requestId: RequestId;
  recent: LiveActivity['tools'];
}

// Borrow the answer reader's state. No second transcript, timers or additional CLI calls.
const readings = new Map<AgentId, Reading>();

export function trackActivity(agentId: AgentId, reading: Reading) {
  readings.set(agentId, reading);
  return () => {
    if (readings.get(agentId) === reading) readings.delete(agentId);
  };
}

export function readLiveActivity(agentId: AgentId): LiveActivity {
  const reading = readings.get(agentId);
  if (!reading) return { requestId: null, tools: [] };
  return { requestId: reading.requestId, tools: [...reading.recent] };
}
