import { AGENT_API_PATH, SubagentList, SubagentStatus } from '@taube-bot/agent-api/contracts';
import { WHO, type Command } from '../command';
import { valueOf } from '../options';
import { usageError } from '../outcome';
export const subagents: Command = {
  path: ['subagents'],
  who: WHO.everyAgent,
  summary: 'List this agent’s sub-agents and their Taube scope flags.',
  spec: {
    positionals: [],
    options: [
      { name: 'status', value: 'STATUS', description: 'running, finished, or all (last 30 days).' },
    ],
  },
  run(args, api) {
    const status = SubagentStatus.safeParse(valueOf(args, 'status') ?? 'all');
    if (!status.success) return Promise.resolve(usageError('Expected running, finished, or all.'));
    return api.call(
      { method: 'GET', path: AGENT_API_PATH.subagents, query: { status: status.data } },
      SubagentList,
    );
  },
};
