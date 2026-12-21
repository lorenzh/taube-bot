import type { WorkingMode } from '@taube-bot/agents/contracts';
import { assertNever } from '@taube-bot/shared/util';
import { managedBlock, withInstruction } from './managed-block';
import { orchestratorRules, type OrchestratorRulesInput } from './orchestrator-rules';

export interface WorkspaceInstructionsInput extends OrchestratorRulesInput {
  readonly workingMode: WorkingMode;
  /** Layer 4 (spec §9.3); the `Instruction` schema caps it at 16 KB when it is saved. */
  readonly instruction: string;
}

/** Layer 2 (spec §9.3, §9.5): the orchestrator block, or nothing for an agent that works itself. */
function workingModeBlock(input: WorkspaceInstructionsInput): string {
  switch (input.workingMode) {
    case 'orchestrator':
      return managedBlock('working-mode', orchestratorRules(input));
    case 'self':
      return '';
    default:
      return assertNever(input.workingMode);
  }
}

/**
 * `/workspace/AGENTS.md` (spec §9.2, §9.3): the working-mode block, then the agent's
 * instruction from the database. The server renders the whole file before each start, so
 * what an agent wrote into it is gone at the next start.
 */
export function renderWorkspaceInstructions(input: WorkspaceInstructionsInput): string {
  const block = workingModeBlock(input);
  return block.length === 0 ? input.instruction : withInstruction(block, input.instruction);
}
