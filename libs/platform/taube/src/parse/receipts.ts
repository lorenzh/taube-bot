import { TaubeSessionId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { parseWith, type ParseResult } from './json';

/**
 * What `dispatch --detach` prints once the run is registered. A follow-up to a finished
 * run gets a new session ID and names its source in `resumedFromSessionId` (spec §9.4).
 */
const DispatchReceiptSchema = z.looseObject({
  sessionId: TaubeSessionId,
  status: z.string(),
  requestId: z.string().optional(),
  resumedFromSessionId: z.string().optional(),
  queue: z.looseObject({ pool: z.string(), position: z.number().int() }).optional(),
});
export type DispatchReceipt = z.infer<typeof DispatchReceiptSchema>;

/** `stopping`: the runner accepted the stop; `interrupted`: the owner was lost and the record closed. */
const StopReceiptSchema = z.looseObject({
  sessionId: TaubeSessionId,
  status: z.enum(['stopping', 'interrupted']),
});
export type StopReceipt = z.infer<typeof StopReceiptSchema>;

export const parseDispatchReceipt = (stdout: string): ParseResult<DispatchReceipt> =>
  parseWith(stdout, DispatchReceiptSchema);

export const parseStopReceipt = (stdout: string): ParseResult<StopReceipt> =>
  parseWith(stdout, StopReceiptSchema);
