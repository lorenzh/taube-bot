import type * as z from 'zod';
import { brandedId } from './branded-id';

/** Slug of an agent; `taube` is the orchestrator. */
export const AgentId = brandedId('AgentId');
export type AgentId = z.infer<typeof AgentId>;

/** Session ID that the Taube CLI reports for a dispatch. */
export const TaubeSessionId = brandedId('TaubeSessionId');
export type TaubeSessionId = z.infer<typeof TaubeSessionId>;

/** ID of a request that Taube or an agent asks the user to answer. */
export const RequestId = brandedId('RequestId');
export type RequestId = z.infer<typeof RequestId>;

export const VaultEntryId = brandedId('VaultEntryId');
export type VaultEntryId = z.infer<typeof VaultEntryId>;
