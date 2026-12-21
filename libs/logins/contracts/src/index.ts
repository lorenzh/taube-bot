import * as z from 'zod';

export const Backend = z.enum(['claude', 'codex', 'grok']);
export type Backend = z.infer<typeof Backend>;
const id = z.uuid();
export const ModeId = z.string().regex(/^[A-Za-z0-9._-]{1,128}$/);
export const LoginCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('start'), backend: Backend }),
  z.strictObject({ action: z.literal('cancel'), backend: Backend, id }),
  z.strictObject({
    action: z.literal('code'),
    backend: z.literal('claude'),
    id,
    code: z.string().regex(/^[a-zA-Z0-9._~#:/+=-]{1,2048}$/),
  }),
  z.strictObject({ action: z.literal('mode'), backend: z.literal('grok'), mode: ModeId }),
  z.strictObject({ action: z.literal('default'), backend: Backend }),
]);
export type LoginCommand = z.infer<typeof LoginCommand>;

const hosts: Record<Backend, string[]> = {
  claude: ['claude.ai', 'platform.claude.com', 'console.anthropic.com'],
  codex: ['auth.openai.com', 'chatgpt.com'],
  grok: ['accounts.x.ai', 'auth.x.ai', 'grok.com', 'x.ai', 'accounts.grok.com'],
};
export function loginUrl(backend: Backend, value: string) {
  return (
    value.length <= 8192 &&
    !/[\s\\]/.test(value) &&
    hosts[backend].some((host) => value.startsWith('https://' + host + '/'))
  );
}
const session = z.strictObject({
  acceptsCode: z.boolean(),
  id,
  url: z.string().nullable(),
  code: z.string().nullable(),
  output: z.string(),
  expiresAt: z.iso.datetime(),
});
export type LoginSession = z.infer<typeof session>;
export const BackendState = z
  .strictObject({
    backend: Backend,
    available: z.boolean(),
    preferred: z.boolean(),
    lastSuccess: z.iso.datetime().nullable(),
    lastFailure: z.iso.datetime().nullable(),
    mode: ModeId.nullable(),
    modes: z.array(ModeId),
    state: z.enum(['unknown', 'ready', 'expired', 'missing-mode', 'probe-failed', 'key-lost']),
    result: z.enum(['failed', 'cancelled', 'timeout', 'success', 'cleanup-failed']).nullable(),
    session: session.nullable(),
  })
  .refine((row) => !row.session?.url || loginUrl(row.backend, row.session.url));
export type BackendState = z.infer<typeof BackendState>;
export const LoginStates = BackendState.array();
