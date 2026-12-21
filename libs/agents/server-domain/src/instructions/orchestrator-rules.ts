import { MAIN_AGENT_HEADER, SUBAGENT_TITLE_PREFIX } from '@taube-bot/agents/contracts';
import type { AgentId } from '@taube-bot/shared/contracts';

export interface OrchestratorRulesInput {
  readonly agentId: AgentId;
  /** Taube sessions per container (settings, start value 4); one is the main agent's run. */
  readonly maxSessions: number;
}

/**
 * Orchestrator rules of spec §9.5 in English. The spec's environment variable
 * `ASSISTANT_AGENT_ID` is `TAUBE_BOT_AGENT_ID` here, like every other renamed `assistant` name.
 */
export function orchestratorRules({ agentId, maxSessions }: OrchestratorRulesInput): string {
  return `# Working mode: orchestrator

These rules apply only when your prompt starts with the line \`${MAIN_AGENT_HEADER}\`.
Without that line you are a sub-agent: do your task yourself. Start further sub-agents only
when your task names "depth N" with N < 3 and you need them. Before you end, wait for your own
sub-agents (\`taube sessions wait\`) and include their results in your answer.

- Delegate work with \`taube dispatch <target> --detach --installed-only --request-id <short-name> [--model ID] [--effort LEVEL]\`,
  the task on stdin. Choose target, model and effort for the task from "Available sub-agent
  targets" or a profile in \`~/.agents/AGENTS.md\`. Give every task a short name that is unique
  across all runs: start it with date and time, for example \`20261220-1412-tests\`.
- Write every task in full: goal, context, expected result. First line:
  \`${SUBAGENT_TITLE_PREFIX} <task in at most 60 characters>\`. Then the line
  "You are a sub-agent of ${agentId}, depth N." (N = 1 for your own sub-agents).
- Parallel sub-agents that write: in a Git repository use \`--worktree\`; outside Git run
  \`mkdir -p /workspace/tasks/<request-id>\` for each, then pass \`--cwd /workspace/tasks/<request-id>\`.
  A group dispatch (\`--target\` more than once) that writes needs \`--worktree\` or \`--shared-cwd\`.
- At most ${maxSessions - 1} sub-agents run at the same time, their own sub-agents included.
- Get results with \`taube sessions wait <id> --include-result\`. For sub-agents of earlier
  runs, and for sub-agents started with a fallback dispatcher, add the scope that
  \`ta subagents\` prints. The same goes for \`taube sessions turns\`, \`sessions send\` and
  \`sessions stop\`.
- Tell the user what you started (request IDs) and summarize the results. Do not wait inside
  your turn for long sub-agents; the server tells you when they end.
- When \`TAUBE_DISPATCHER\` is empty in your shell, add \`--dispatcher agent:$TAUBE_BOT_AGENT_ID\`.
  When a dispatch ends with \`caller_required\`, repeat it with
  \`--caller-harness <your backend, for example grok> --caller-session-id <TAUBE_DISPATCHER or TAUBE_BOT_AGENT_ID>\`.
`;
}
