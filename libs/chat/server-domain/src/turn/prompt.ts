import { MAIN_AGENT_HEADER, type WorkingMode } from '@taube-bot/agents/contracts';

export interface PromptParts {
  readonly workingMode: WorkingMode;
  /** The block of `buildHandover`, only in the first prompt of a new session. */
  readonly handover?: string | undefined;
  /** Running and recently finished sub-agents (§9.5). */
  readonly subagents?: string | undefined;
  readonly decisions?: string | undefined;
  readonly message: string;
}

/**
 * The prompt of a turn in the order of spec §9.4: header (orchestrators only), handover,
 * message. Sub-agent summaries follow the main header for either working mode.
 */
export function composePrompt({
  workingMode,
  handover,
  message,
  subagents,
  decisions,
}: PromptParts): string {
  const parts = [
    ...(workingMode === 'orchestrator' ? [MAIN_AGENT_HEADER] : []),
    ...(subagents ? [subagents] : []),
    ...(decisions ? [decisions] : []),
    ...(handover === undefined ? [] : [handover]),
    message,
  ];
  return parts.join('\n\n');
}
