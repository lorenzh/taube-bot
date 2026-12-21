import {
  AGENT_API_PATH,
  SubagentList,
  SubagentOffset,
  SubagentStatus,
} from '@taube-bot/agent-api/contracts';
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
      {
        name: 'offset',
        value: 'N',
        description: 'Skip N records. Each page contains up to 50 records.',
      },
      { name: 'status', value: 'STATUS', description: 'running, finished, or all (last 30 days).' },
    ],
  },
  run(args, api) {
    const status = SubagentStatus.safeParse(valueOf(args, 'status') ?? 'all');
    if (!status.success) return Promise.resolve(usageError('Expected running, finished, or all.'));
    const offset = valueOf(args, 'offset') ?? '0';
    if (!SubagentOffset.safeParse(offset).success)
      return Promise.resolve(usageError('Expected a non-negative offset.'));
    return api.call(
      { method: 'GET', path: AGENT_API_PATH.subagents, query: { status: status.data, offset } },
      SubagentList,
    );
  },
};
