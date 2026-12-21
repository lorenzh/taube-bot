import { sessionStatuses, type SessionRecord } from '@losoft/taube/contract';
import * as z from 'zod';
import { contractSchema } from './contract-schema';

const Selected = z.looseObject({
  model: z.string().nullable(),
  effort: z.string().nullable(),
});

/**
 * A session record of `sessions list`, `wait` and `watch`: every required field of the
 * contract's `SessionRecord`, and the optional ones this library reads. Absent optional
 * fields are unknown, not empty (contract rule).
 */
export const SessionRecordSchema = contractSchema<SessionRecord>(
  z.looseObject({
    id: z.string().min(1),
    requestId: z.string().optional(),
    resumedFromSessionId: z.string().optional(),
    acpSessionId: z.string().nullable(),
    target: z.string(),
    cwd: z.string(),
    dispatcher: z.string().nullable(),
    status: z.enum(sessionStatuses),
    startedAt: z.string(),
    finishedAt: z.string().nullable(),
    exitCode: z.number().int().nullable(),
    selection: z.looseObject({ requested: Selected, confirmed: Selected }),
    error: z.string().nullish(),
    failure: z.looseObject({ code: z.string() }).optional(),
  }),
);
