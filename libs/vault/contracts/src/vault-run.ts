import { TaubeSessionId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { EntryName, FieldName } from './entry';
import { VAULT_LIMITS } from './vault.constants';
import { FORWARDED_ENV, VAULT_RUN_LIMITS } from './vault-run.constants';

/** A NUL byte cannot pass `exec`; a string with one is no command an agent can mean. */
const hasNoNul = (text: string) => !text.includes('\0');

/** `entry.field` as `--env VAR=entry.field` and `--stdin entry.field` name a value. */
export const VaultSecretRef = z.strictObject({ entry: EntryName, field: FieldName });
export type VaultSecretRef = z.infer<typeof VaultSecretRef>;

/** Keep the image search path and the launcher process marker under their owners’ control. */
export const EnvVariableName = z
  .string()
  .max(VAULT_LIMITS.name)
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/)
  .refine((name) => name !== 'PATH' && name !== 'TAUBE_BOT_EXEC_ID');

export const EnvBinding = z.strictObject({ variable: EnvVariableName, ...VaultSecretRef.shape });
export type EnvBinding = z.infer<typeof EnvBinding>;

const ForwardedValue = z.string().max(VAULT_RUN_LIMITS.pathChars).refine(hasNoNul);

/** `DISPLAY`, `LANG`, `TERM` and `HOME` of the caller, as far as they are set. */
export const ForwardedEnv = z.strictObject(
  Object.fromEntries(FORWARDED_ENV.map((name) => [name, ForwardedValue.optional()])) as Record<
    (typeof FORWARDED_ENV)[number],
    z.ZodOptional<typeof ForwardedValue>
  >,
);
export type ForwardedEnv = z.infer<typeof ForwardedEnv>;

const distinctVariables = (env: readonly EnvBinding[]) =>
  new Set(env.map(({ variable }) => variable)).size === env.length;

/**
 * Body of `POST /vault-run` (spec §5.3 step 1). `argv` is not capped here: a command over
 * `AUDIT_LIMITS` is refused and audited as `command-too-long`, which the request cap of the
 * route bounds. `dispatcher` is `TAUBE_DISPATCHER`; it only names the session in the audit.
 */
export const VaultRunInput = z
  .strictObject({
    argv: z
      .array(z.string().refine(hasNoNul))
      .min(1)
      .refine(([program = '']) => program !== '', 'program must not be empty')
      // The audit keeps at least the program of a refused command, so it has a cap of its own.
      .refine(([program = '']) => program.length <= VAULT_RUN_LIMITS.pathChars, 'program too long'),
    cwd: z.string().startsWith('/').max(VAULT_RUN_LIMITS.pathChars).refine(hasNoNul),
    env: z.array(EnvBinding).max(VAULT_RUN_LIMITS.envBindings).refine(distinctVariables),
    stdin: VaultSecretRef.nullable(),
    forwardedEnv: ForwardedEnv,
    timeoutSeconds: z
      .int()
      .min(1)
      .max(VAULT_RUN_LIMITS.maxTimeoutSeconds)
      .default(VAULT_RUN_LIMITS.defaultTimeoutSeconds),
    dispatcher: z.string().max(VAULT_RUN_LIMITS.dispatcherChars).pipe(TaubeSessionId).nullable(),
  })
  .refine(({ env, stdin }) => env.length > 0 || stdin !== null, 'name at least one value');
export type VaultRunInput = z.infer<typeof VaultRunInput>;

/**
 * One line of the answer stream of `POST /vault-run`: masked output, then one `exit` or
 * `error`. An entry with output mode `exit-code-only` sends no `output` (spec §5.3, E69).
 */
export const VaultRunFrame = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('output'),
    stream: z.enum(['stdout', 'stderr']),
    data: z.string(),
  }),
  z.strictObject({
    type: z.literal('exit'),
    exitCode: z.int(),
    /** The server stopped the program at its time limit. */
    timedOut: z.boolean(),
    /** Output past `VAULT_RUN_LIMITS.outputMaxBytes` was dropped. */
    outputTruncated: z.boolean(),
  }),
  z.strictObject({ type: z.literal('error'), code: z.string() }),
]);
export type VaultRunFrame = z.infer<typeof VaultRunFrame>;
