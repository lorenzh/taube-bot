import * as z from 'zod';
import { AgentIdParam, RequestIdParam } from './chat-message';
const id = z.int().positive();
const Effort = z.enum(['default', 'low', 'medium', 'high']);
export const ContextSettings = z.strictObject({
  enabled: z.boolean(),
  backend: z.enum(['local', 'ollama']),
  model: z.string().min(1).max(128),
  effort: Effort,
  window: z.int().min(0).max(10),
  budget: z.int().min(400).max(4000),
  retentionDays: z.int().min(0).max(90),
});
export type ContextSettings = z.infer<typeof ContextSettings>;
export const ContextPolicy = z.strictObject({
  summaries: z.boolean(),
  injection: z.boolean(),
  tools: z.boolean(),
});
export type ContextPolicy = z.infer<typeof ContextPolicy>;
export const SummaryText = z.strictObject({
  full: z.string().trim().min(1).max(1200),
  short: z.string().trim().min(1).max(400),
  topic: z.string().trim().min(1).max(120),
  sources: z.array(id).max(32),
});
export type SummaryText = z.infer<typeof SummaryText>;
export const SessionSummary = z.object({
  sessionId: id,
  version: id,
  status: z.enum(['ready', 'pending', 'failed']),
  text: SummaryText.nullable(),
  updatedAt: z.string(),
  model: z.string(),
  effort: z.string(),
});
export type SessionSummary = z.infer<typeof SessionSummary>;
export const Inspection = z.object({
  sessionId: z.int().nonnegative(),
  requestId: z.string(),
  status: z.enum(['accepted', 'failed', 'uncertain', 'completed', 'aborted']).optional(),
  durationMs: z.int().nonnegative().optional(),
  sectionId: id.optional(),
  errorCode: z.string().optional(),
  mode: z.enum(['fresh', 'resume', 'fallback', 'private', 'preview']),
  backend: z.string(),
  at: z.string(),
  estimatedTokens: z.int().nonnegative(),
  blocks: z.array(
    z.object({
      kind: z.enum(['global', 'agent', 'summary', 'memory', 'fallback', 'notice']),
      label: z.string(),
      text: z.string(),
      tokens: z.number(),
      redacted: z.boolean().optional(),
    }),
  ),
  excluded: z.array(z.string()),
  tools: z.array(z.string()),
});
export type Inspection = z.infer<typeof Inspection>;
export const ContextCommand = z.strictObject({
  action: z.enum([
    'settings',
    'saveSettings',
    'test',
    'policy',
    'savePolicy',
    'list',
    'inspect',
    'preview',
    'retry',
    'edit',
  ]),
  agentId: AgentIdParam.optional(),
  sessionId: id.optional(),
  requestId: RequestIdParam.optional(),
  offset: z.int().min(0).max(1000000).optional(),
  settings: ContextSettings.optional(),
  policy: ContextPolicy.optional(),
  summary: SummaryText.optional(),
  version: id.optional(),
  query: z.string().max(512).optional(),
});
export type ContextCommand = z.infer<typeof ContextCommand>;
export const ContextResult = z.object({
  sessionId: id.optional(),
  canSummarize: z.boolean().optional(),
  settings: ContextSettings.optional(),
  policy: ContextPolicy.optional(),
  models: z.array(z.string()).optional(),
  summaries: z.array(SessionSummary).optional(),
  nextOffset: z.number().nullable().optional(),
  inspection: Inspection.optional(),
  sample: SummaryText.optional(),
  durationMs: z.number().optional(),
  error: z.string().optional(),
});
export type ContextResult = z.infer<typeof ContextResult>;
