import { AGENT_API_LIMITS, AGENT_API_PATH, NotifyResult } from '@taube-bot/agent-api/contracts';
import { WHO, type Command } from '../command';

export const notifyCommand: Command = {
  path: ['notify'],
  summary: `Send a push notification to the user (at most ${AGENT_API_LIMITS.notifyPerHour} per hour, all sub-agents together).`,
  who: WHO.everyAgent,
  spec: { options: [], positionals: ['TEXT'] },
  run: ({ positionals }, api) =>
    api.call(
      { method: 'POST', path: AGENT_API_PATH.notify, body: { text: positionals[0] } },
      NotifyResult,
    ),
};
