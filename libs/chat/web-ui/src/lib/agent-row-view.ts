import type { WorkingMode } from '@taube-bot/agents/contracts';
import type { ChatContainer } from '@taube-bot/chat/contracts';

/** One line of the agent list as the component shows it; the page builds it from the stores. */
export interface AgentRowView {
  readonly id: string;
  readonly name: string;
  readonly taube: boolean;
  readonly backend: string;
  readonly mode: WorkingMode;
  /** `null` while the state is unknown. */
  readonly container: ChatContainer | null;
  readonly lastText: string | null;
  readonly timeLabel: string | null;
}
