import { AGENT_ID_PATTERN } from '@taube-bot/shared/contracts';
import * as z from 'zod';
const id = z.int().positive();
const offset = z.int().min(0).max(1_000_000).optional();
const scope = z.union([z.literal('@global'), z.string().regex(AGENT_ID_PATTERN)]);
const plain = (limit: number) =>
  z
    .string()
    .max(limit)
    .trim()
    .min(1)
    .refine((v) => !v.includes('\0'));
const fields = { key: plain(100), text: plain(1600) };
const query = z
  .string()
  .max(256)
  .refine((v) => !v.includes('\0'));
const status = z.enum(['active', 'archived', 'pending']);
const edit = { id: id.optional(), version: id.optional() };
function paired(change: { id?: number | undefined; version?: number | undefined }) {
  return (change.id === undefined) === (change.version === undefined);
}
export const MemoryItem = z.object({
  id: z.int(),
  scope,
  ...fields,
  pinned: z.boolean(),
  sourceId: id.nullable(),
  version: id,
  createdAt: z.iso.datetime(),
  author: z.string().max(64),
  status,
  archive: z.boolean(),
  targetId: id.nullable(),
  targetVersion: id.nullable(),
});
export type MemoryItem = z.infer<typeof MemoryItem>;
export const MemoryResult = z.object({
  items: z.array(MemoryItem).max(50),
  nextOffset: z.int().nullable(),
  error: z.enum(['missing', 'conflict', 'limit', 'invalid']).nullable(),
});
export type MemoryResult = z.infer<typeof MemoryResult>;
export const MemoryCommand = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('list'),
    scope,
    query: query.optional(),
    status: status.optional(),
    offset,
  }),
  z.strictObject({ action: z.literal('history'), id, offset }),
  z
    .strictObject({
      action: z.literal('save'),
      scope,
      ...fields,
      pinned: z.boolean(),
      sourceId: id.optional(),
      ...edit,
    })
    .refine(paired),
  z.strictObject({ action: z.enum(['accept', 'reject', 'archive', 'delete']), id, version: id }),
  z.strictObject({ action: z.literal('restore'), id, version: id, from: id }),
]);
export type MemoryCommand = z.infer<typeof MemoryCommand>;
const toolScope = z.enum(['global', 'agent']);
export const MemoryTool = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('search'),
    type: z.enum(['summary', 'memory', 'all']).optional(),
    query,
    scope: toolScope.optional(),
    since: z.iso.datetime().optional(),
    until: z.iso.datetime().optional(),
    status: z.enum(['active', 'archived']).optional(),
    offset,
  }),
  z.strictObject({
    action: z.literal('get'),
    id: z.int(),
    type: z.enum(['summary', 'memory']).optional(),
    offset,
  }),
  z.strictObject({ action: z.literal('history'), id, offset }),
  z
    .strictObject({
      action: z.literal('propose'),
      scope: toolScope,
      ...fields,
      sourceId: id,
      ...edit,
      archive: z.boolean().optional(),
    })
    .refine((v) => paired(v) && (!v.archive || v.id !== undefined)),
]);
export type MemoryTool = z.infer<typeof MemoryTool>;
