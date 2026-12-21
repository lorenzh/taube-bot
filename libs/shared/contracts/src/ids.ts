import type * as z from 'zod';
import { brandedId } from './branded-id';

/**
 * Longest agent ID: the launcher names the container `agent-<id>` and accepts only
 * `^agent-[a-z0-9][a-z0-9-]{0,62}$` (spec §8.1).
 */
export const AGENT_ID_MAX_LENGTH = 63;

/**
 * Shape of an agent ID: lowercase letters and digits joined by single dashes (spec §9.1), at
 * most `AGENT_ID_MAX_LENGTH` characters.
 */
export const AGENT_ID_PATTERN = /^(?=.{1,63}$)[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Slug of an agent; `taube` is the orchestrator. */
export const AgentId = brandedId('AgentId');
export type AgentId = z.infer<typeof AgentId>;

/** Session ID that the Taube CLI reports for a dispatch. */
export const TaubeSessionId = brandedId('TaubeSessionId');
export type TaubeSessionId = z.infer<typeof TaubeSessionId>;

/** Handle a dispatch gets with Taube's `--request-id`; a queue entry's ID (spec §2.3, §10.2). */
export const RequestId = brandedId('RequestId');
export type RequestId = z.infer<typeof RequestId>;

export const VaultEntryId = brandedId('VaultEntryId');
export type VaultEntryId = z.infer<typeof VaultEntryId>;
