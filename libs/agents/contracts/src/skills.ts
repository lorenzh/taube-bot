import * as z from 'zod';
import { utf8Length as length } from './utf8-length';
import { AGENT_ID_PATTERN } from '@taube-bot/shared/contracts';
const name = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const agent = z.string().regex(AGENT_ID_PATTERN);
const scope = z.union([agent, z.literal('@global')]);
const repo = z
  .string()
  .max(140)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}$/);
const commit = z.string().regex(/^[a-f0-9]{40}$/);
const id = z.int().positive();
const query = z.string().trim().min(1).max(128);
const target = { scope: scope.optional() };
export const SkillsTool = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('search'), query }),
  z.strictObject({
    action: z.literal('inspect'),
    source: repo,
    name: name.optional(),
    ref: commit.optional(),
  }),
  z.strictObject({ action: z.literal('list'), ...target }),
  z.strictObject({ action: z.literal('history'), ...target, name }),
  z.strictObject({ action: z.literal('status'), id: id.optional() }),
  z.strictObject({
    action: z.literal('install'),
    ...target,
    source: repo,
    name,
    ref: commit.optional(),
  }),
  ...(['update', 'remove', 'enable', 'disable'] as const).map((action) =>
    z.strictObject({ action: z.literal(action), ...target, name }),
  ),
]);
export type SkillsTool = z.infer<typeof SkillsTool>;
const content = z
  .string()
  .max(131072)
  .refine((v) => !/[\uD800-\uDFFF]/u.test(v) && !v.includes('\0') && length(v) <= 131072);
export const SkillsCommand = z.strictObject({
  action: z.enum([
    'search',
    'inspect',
    'get',
    'list',
    'history',
    'status',
    'install',
    'update',
    'remove',
    'enable',
    'disable',
    'approve',
    'reject',
    'restore',
    'save',
  ]),
  ...target,
  name: name.optional(),
  source: z.string().max(512).optional(),
  query: query.optional(),
  ref: commit.optional(),
  id: id.optional(),
  version: id.optional(),
  content: content.optional(),
});
export type SkillsCommand = z.infer<typeof SkillsCommand>;
export const SkillHit = z.object({
  name,
  source: z.union([repo, z.literal('@system'), z.literal('@local')]),
  ref: z.union([commit, z.literal(''), z.literal('builtin'), z.literal('local')]),
  description: z.string().max(1024),
});
export type SkillHit = z.infer<typeof SkillHit>;
const file = z.strictObject({
  path: z
    .string()
    .min(1)
    .max(256)
    .refine((p) =>
      p
        .split('/')
        .every(
          (part) =>
            Array.from(part).every((c) => c.charCodeAt(0) >= 32) && /^[^./\\][^/\\]*$/u.test(part),
        ),
    ),
  content,
});
export const SkillBundle = SkillHit.extend({ files: z.array(file).min(1).max(100) }).refine(
  (b) =>
    b.files.some((f) => f.path === 'SKILL.md') &&
    new Set(b.files.map((f) => f.path)).size === b.files.length &&
    b.files.reduce((n, f) => n + length(f.content), 0) <= 524288,
);
export type SkillBundle = z.infer<typeof SkillBundle>;
export const SkillItem = SkillHit.extend({
  scope: z.union([scope, z.literal('@system')]),
  enabled: z.boolean(),
  version: id,
  updatedAt: z.string(),
  inherited: z.boolean(),
  overrides: z.boolean(),
});
export type SkillItem = z.infer<typeof SkillItem>;
export const SkillProposal = z.object({
  id,
  action: z.string(),
  scope,
  name,
  source: z.string(),
  ref: z.string(),
  agentId: agent,
  status: z.enum(['pending', 'approved', 'rejected']),
  createdAt: z.string(),
});
export type SkillProposal = z.infer<typeof SkillProposal>;
export const SkillsResult = z.object({
  items: z.array(SkillItem).optional(),
  hits: z.array(SkillHit).optional(),
  proposals: z.array(SkillProposal).optional(),
  bundle: SkillBundle.optional(),
  error: z.string().optional(),
});
export type SkillsResult = z.infer<typeof SkillsResult>;
export { repo as SkillSource, commit as SkillCommit };
