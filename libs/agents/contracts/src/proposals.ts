import { AgentId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { CreateAgentInput, UpdateAgentInput, Instruction, SetupScript } from './agent';
import { AGENT_ID_PATTERN } from './agents.constants';

const agentId = z.string().regex(AGENT_ID_PATTERN).pipe(AgentId);
export const ProposalChange = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('agents-create'), fields: CreateAgentInput }),
  z.strictObject({
    action: z.literal('agents-update'),
    agentId,
    fields: UpdateAgentInput.refine((fields) => Object.keys(fields).length > 0),
  }),
  z.strictObject({ action: z.literal('agents-delete'), agentId }),
  z.strictObject({ action: z.literal('global-instructions'), text: Instruction }),
  z.strictObject({ action: z.literal('global-setup'), text: SetupScript }),
]);
export type ProposalChange = z.infer<typeof ProposalChange>;
export const ProposalDecision = z.enum(['accepted', 'rejected']);
export type ProposalDecision = z.infer<typeof ProposalDecision>;
export const Proposal = z.object({
  id: z.int().positive(),
  change: ProposalChange,
  createdAt: z.iso.datetime(),
});
export type Proposal = z.infer<typeof Proposal>;
export const ProposalReceipt = z.object({ id: z.int().positive(), message: z.string() });
export type ProposalReceipt = z.infer<typeof ProposalReceipt>;
export const GlobalFiles = z.strictObject({ instruction: Instruction, setupScript: SetupScript });
export type GlobalFiles = z.infer<typeof GlobalFiles>;
