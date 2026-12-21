import { AGENTS_ERROR, INSTRUCTION_MAX_BYTES, utf8Length } from '@taube-bot/agents/contracts';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { withInstruction } from './managed-block';
import { renderSystemRules, type SystemRulesInput } from './system-rules';

export interface GlobalInstructionsInput extends SystemRulesInput {
  /** Layer 3 (spec §9.3): set by the user, or by Taube through a proposal. */
  readonly globalInstruction: string;
}

export type GlobalInstructionsError =
  typeof AGENTS_ERROR.systemRulesTooLarge | typeof AGENTS_ERROR.globalInstructionTooLarge;

/**
 * `DATA/global/AGENTS.md` (spec §9.2, §9.3): the system rules on top, then the global
 * instruction. Each layer may take 16 KB. The server renders it before each start and after
 * each model probe, which changes the list of sub-agent targets.
 */
export function renderGlobalInstructions(
  input: GlobalInstructionsInput,
): Result<string, GlobalInstructionsError> {
  const rules = renderSystemRules(input);
  if (utf8Length(rules) > INSTRUCTION_MAX_BYTES) return err(AGENTS_ERROR.systemRulesTooLarge);
  if (utf8Length(input.globalInstruction) > INSTRUCTION_MAX_BYTES) {
    return err(AGENTS_ERROR.globalInstructionTooLarge);
  }
  return ok(withInstruction(rules, input.globalInstruction));
}
