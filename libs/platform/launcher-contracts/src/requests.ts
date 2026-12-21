import { TimeZone } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { ROLES } from './roles.constants';

// Request bodies of the launcher API (spec §8.1). Every object is strict: an
// unknown field, such as `image`, `binds`, `ports`, `capabilities` or
// `privileged`, makes the request invalid. The template lives in the launcher.

const MIB = 1024 * 1024;
/** Docker refuses less; real limits are far above (spec §8.4). */
export const MIN_MEMORY_BYTES = 64 * MIB;
/** Docker reads 0 NanoCpus as no limit, so a tiny value must never round down to it. */
export const MIN_CPUS = 0.1;

export const Role = z.enum(ROLES);
export type Role = z.infer<typeof Role>;

/** Wanted limits; the launcher clamps them to its upper bounds (spec §8.4). */
export const ContainerLimits = z.strictObject({
  memoryBytes: z.number().int().min(MIN_MEMORY_BYTES),
  cpus: z.number().min(MIN_CPUS),
});
export type ContainerLimits = z.infer<typeof ContainerLimits>;

/** `ensure` and `recreate`: the settings a container is created with. */
export const EnsureRequest = z.strictObject({
  role: Role,
  limits: ContainerLimits,
  /** Becomes `CLAUDE_CODE_OAUTH_TOKEN` in the container (spec §3.2). */
  claudeToken: z.string().min(1).optional(),
  /** Server time zone; becomes `TZ` in the container (spec §11.3). */
  timezone: TimeZone,
});
export type EnsureRequest = z.infer<typeof EnsureRequest>;

/** Environment variable names as a shell accepts them. */
const EnvName = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);

export const ExecRequest = z.strictObject({
  argv: z.array(z.string()).min(1),
  /** Written to stdin at the start; stdin is closed afterwards unless `tty` is set. */
  stdin: z.string().optional(),
  /** Runs the command in a PTY; stdin stays open for `input` (spec §11.7). */
  tty: z.boolean().optional(),
  /** May hold vault values (spec §5.3); the launcher never logs it. */
  env: z.record(EnvName, z.string()).optional(),
  cwd: z.string().startsWith('/').optional(),
});
export type ExecRequest = z.infer<typeof ExecRequest>;

/** More input for a running exec with a PTY, such as a login code. */
export const ExecInputRequest = z.strictObject({ data: z.string().min(1) });
export type ExecInputRequest = z.infer<typeof ExecInputRequest>;

export const KILL_SIGNALS = ['TERM', 'KILL'] as const;
export const KillSignal = z.enum(KILL_SIGNALS);
export type KillSignal = z.infer<typeof KillSignal>;

export const KillRequest = z.strictObject({ signal: KillSignal.default('TERM') });
export type KillRequest = z.infer<typeof KillRequest>;
