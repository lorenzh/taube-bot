import { z } from 'zod';
import { Backend } from './agent';

/**
 * A backend agents can dispatch sub-agents to, with the model and effort IDs of its last
 * model probe (`taube surfaces <target> --models`, spec §9.3, §10.2, E53). A backend without
 * a login is not in the list.
 */
export const SubagentTarget = z.object({
  target: Backend,
  models: z.array(z.string()),
  efforts: z.array(z.string()),
});
export type SubagentTarget = z.infer<typeof SubagentTarget>;

/** A sub-agent profile from the server settings (spec §11.3, E53); agents may still choose freely. */
export const SubagentProfile = z.object({
  name: z.string(),
  target: Backend,
  model: z.string().optional(),
  effort: z.string().optional(),
  /** What the profile is for, in the user's words. */
  purpose: z.string(),
});
export type SubagentProfile = z.infer<typeof SubagentProfile>;
