import * as z from 'zod';

export const LIVE_TEXT_MAX = 4096;

// Only whole, recognized lines. Free text (including paths and test names) may contain credentials.
const lines = [
  /^\/workspace$/u,
  /^\d{1,8} (?:pass|fail|skip|todo|expect\(\) calls)$/u,
  /^Ran \d{1,8} tests? across \d{1,8} files?\. \[\d{1,8}(?:\.\d{1,5})?(?:ms|s)\]$/u,
  /^Bundled \d{1,8} modules? in \d{1,8}(?:\.\d{1,5})?(?:ms|s)$/u,
  /^\d{1,6} tasks: \d{1,6} succeeded(?:, \d{1,6} failed)?$/u,
  /^(?:Changes to be committed:|Changes not staged for commit:|Untracked files:|nothing to commit, working tree clean|No commits yet)$/u,
];
export function isLiveLine(line: string): boolean {
  return line.length <= 120 && lines.some((pattern) => pattern.test(line));
}

const fields = { runId: z.uuid() };
const batch = z
  .string()
  .min(1)
  .max(LIVE_TEXT_MAX)
  .refine((text) => text.endsWith('\n') && text.slice(0, -1).split('\n').every(isLiveLine));
export const LiveOutput = z.discriminatedUnion('action', [
  z.strictObject({
    ...fields,
    action: z.literal('start'),
    text: z.enum(['build', 'check', 'test', 'pwd', 'status']),
  }),
  z.strictObject({ ...fields, action: z.literal('output'), text: batch }),
  z.strictObject({
    ...fields,
    action: z.literal('end'),
    text: z.string().regex(/^exit \d{1,3}$/u),
  }),
]);
export type LiveOutput = z.infer<typeof LiveOutput>;
export const LiveAck = z.strictObject({ accepted: z.boolean() });
