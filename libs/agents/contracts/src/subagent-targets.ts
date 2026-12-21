import * as z from 'zod';
import { Backend } from './agent';
import {
  MODEL_ID_MAX_LENGTH,
  PROFILE_NAME_MAX_LENGTH,
  PROFILE_PURPOSE_MAX_LENGTH,
} from './agents.constants';

/** Control characters and line or paragraph separators. */
const LINE_BREAKING = /[\p{Cc}\p{Zl}\p{Zp}]/u;

/**
 * Text the server writes into one line of the system rules (spec §9.3). A line break would let
 * a probe result or a setting add rules of its own.
 */
function oneLine(maxLength: number) {
  return z
    .string()
    .min(1)
    .max(maxLength)
    .refine((text) => !LINE_BREAKING.test(text), {
      message: 'no line breaks or control characters',
    });
}

const ModelOrEffort = oneLine(MODEL_ID_MAX_LENGTH);

/**
 * A backend agents can dispatch sub-agents to, with the model and effort IDs of its last
 * model probe (`taube surfaces <target> --models`, spec §9.3, §10.2, E53). A backend without
 * a login is not in the list.
 */
export const SubagentTarget = z.object({
  target: Backend,
  models: z.array(ModelOrEffort),
  efforts: z.array(ModelOrEffort),
});
export type SubagentTarget = z.infer<typeof SubagentTarget>;

/** A sub-agent profile from the server settings (spec §11.3, E53); agents may still choose freely. */
export const SubagentProfile = z.object({
  name: oneLine(PROFILE_NAME_MAX_LENGTH),
  target: Backend,
  model: ModelOrEffort.optional(),
  effort: ModelOrEffort.optional(),
  /** What the profile is for, in the user's words. */
  purpose: oneLine(PROFILE_PURPOSE_MAX_LENGTH),
});
export type SubagentProfile = z.infer<typeof SubagentProfile>;
