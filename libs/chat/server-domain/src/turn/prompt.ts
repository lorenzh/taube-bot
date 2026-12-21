import { MAIN_AGENT_HEADER, type WorkingMode } from '@taube-bot/agents/contracts';

export interface PromptParts {
  readonly workingMode: WorkingMode;
  /** The block of `buildHandover`, only in the first prompt of a new session. */
  readonly handover?: string | undefined;
  /** The content of the queue entry. */
  readonly subagents?: string | undefined;
  readonly message: string;
}

/**
 * The prompt of a turn in the order of spec §9.4: header (orchestrators only), handover,
 * message. The sub-agent lines of the header (§9.5), system lines (§4.3) and attachments
 * come with their domains.
 */
export function composePrompt({ workingMode, handover, message, subagents }: PromptParts): string {
  const parts = [
    ...(workingMode === 'orchestrator' ? [MAIN_AGENT_HEADER] : []),
    ...(subagents ? [subagents] : []),
    ...(handover === undefined ? [] : [handover]),
    message,
  ];
  return parts.join('\n\n');
}
