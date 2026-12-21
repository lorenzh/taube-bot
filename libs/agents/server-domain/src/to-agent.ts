import type { Agent } from '@taube-bot/agents/contracts';
import type { AgentRow } from '@taube-bot/agents/server-data';
import type { AgentsDependencies } from './agents-dependencies';

/** An agent as the API shows it: the record plus its `/workspace/setup.sh` (spec §3.4). */
export function toAgent({ setupScripts }: AgentsDependencies, row: AgentRow): Agent {
  const script = setupScripts.read(row.id);
  return { ...row, setupScript: script.content, setupScriptState: script.state };
}
