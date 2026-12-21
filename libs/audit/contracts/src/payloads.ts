import { brandedId, VaultEntryId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { AUDIT_LIMITS } from './limits.constants';
import { utf8Length } from './utf8';

// Payloads per event type (spec §6). Every schema is strict: a field that is not listed
// is rejected instead of being stored. No schema has a field meant for a secret value
// (spec §5.4); free-text fields such as a description or an open field's value are not
// inspected, so the vault must never pass a secret value there. Sizes are capped by
// AUDIT_LIMITS; an event over a cap is refused whole.

/** ID that `vault run` gets from the server; pairs "started" with "finished" or "interrupted". */
export const VaultRunId = brandedId('VaultRunId');
export type VaultRunId = z.infer<typeof VaultRunId>;

const Name = z.string().min(1).max(AUDIT_LIMITS.name);
const Path = z.string().min(1).max(AUDIT_LIMITS.path);
const FieldValue = z.string().max(AUDIT_LIMITS.fieldValue);
/** Calls past the cap of a turn's bundle; present only when some were not listed. */
const Overflow = z.number().int().positive().optional();

/** Host, type and programs of a vault entry (spec §5.2). */
export const AuditedVaultRules = z.strictObject({
  type: z.enum(['cli-token', 'web-login']),
  host: Name.nullable(),
  programs: z.array(Name).max(AUDIT_LIMITS.listItems),
});
export type AuditedVaultRules = z.infer<typeof AuditedVaultRules>;

export const CreatedPayload = z.strictObject({
  name: Name,
  description: FieldValue,
  /** Non-secret fields with their values, e.g. a user name. */
  openFields: z
    .record(Name, FieldValue)
    .refine((fields) => Object.keys(fields).length <= AUDIT_LIMITS.openFields),
  /** Names of the secret fields; their values never reach the audit. */
  secretFields: z.array(Name).max(AUDIT_LIMITS.listItems),
  rules: AuditedVaultRules,
});

const FieldChange = z.strictObject({
  field: Name,
  before: FieldValue.nullable(),
  after: FieldValue.nullable(),
});
/** Changes of non-secret fields; the audit refuses a secret field's name here. */
export const ChangedPayload = z.strictObject({
  changes: z.array(FieldChange).min(1).max(AUDIT_LIMITS.openFields),
});

export const RulesChangedPayload = z.strictObject({
  before: AuditedVaultRules,
  after: AuditedVaultRules,
});

/** Only that a secret field was set and whether it replaced a value (spec §6). */
export const ValueSetPayload = z.strictObject({ field: Name, replaced: z.boolean() });

export const EmptyPayload = z.strictObject({});

export const DeletedPayload = z.strictObject({ name: Name });

const VaultQuery = z.discriminatedUnion('command', [
  z.strictObject({ command: z.literal('list') }),
  z.strictObject({ command: z.literal('get'), entryId: VaultEntryId }),
]);
export type VaultQuery = z.infer<typeof VaultQuery>;

/**
 * A refused `ta vault` request of an agent: the command, the entry name the agent gave, the
 * entry it names (if any) and the vault's error code. Agent requests never carry a value.
 */
export const VaultRefusal = z.strictObject({
  command: z.enum(['get', 'create', 'update']),
  name: Name,
  entryId: VaultEntryId.nullable(),
  reason: Name,
});
export type VaultRefusal = z.infer<typeof VaultRefusal>;

/**
 * Refused requests of one turn; identical ones collapse into one item with a count. Up to 256
 * distinct refusals are listed; `overflow` counts the refused calls past them.
 */
export const RefusedPayload = z.strictObject({
  turnId: Name,
  refusals: z
    .array(VaultRefusal.extend({ count: z.number().int().positive() }))
    .min(1)
    .max(AUDIT_LIMITS.listItems),
  overflow: Overflow,
});

/** The first 256 `ta vault list/get` calls of a turn; `overflow` counts the rest. */
export const QueriedPayload = z.strictObject({
  turnId: Name,
  queries: z.array(VaultQuery).min(1).max(AUDIT_LIMITS.listItems),
  overflow: Overflow,
});

/** `entry.field` of `--stdin`, by name as `vault run` names it. */
const SecretRef = { entry: Name, field: Name };

/** The command as `vault run` asked for it: names of variables and fields, never values. */
const RunCommand = {
  // Arguments after the program may be empty strings, as in `git commit -m ""`.
  argv: z
    .array(z.string())
    .min(1)
    .max(AUDIT_LIMITS.argvItems)
    .refine(([program]) => program !== '', 'program must not be empty')
    .refine(
      (argv) => argv.reduce((bytes, arg) => bytes + utf8Length(arg), 0) <= AUDIT_LIMITS.argvBytes,
      'command too long',
    ),
  cwd: Path,
  env: z.array(z.strictObject({ variable: Name, ...SecretRef })).max(AUDIT_LIMITS.listItems),
  stdin: z.strictObject(SecretRef).nullable(),
};

export const RunStartedPayload = z.strictObject({ runId: VaultRunId, ...RunCommand });

export const RunFinishedPayload = z.strictObject({
  runId: VaultRunId,
  exitCode: z.number().int(),
  durationMs: z.number().int().nonnegative(),
  outputTruncated: z.boolean(),
});

export const RunInterruptedPayload = z.strictObject({ runId: VaultRunId });

export const RunRejectedPayload = z.strictObject({ ...RunCommand, reason: Name });

export const ProposalPayload = z.strictObject({
  proposalId: z.number().int().positive(),
  action: z.enum([
    'agents-create',
    'agents-update',
    'agents-delete',
    'global-instructions',
    'global-setup',
  ]),
  /** Fields or diff of the proposal (spec §4.3). */
  content: z.string().min(1).max(AUDIT_LIMITS.proposalContent),
  decision: z.enum(['accepted', 'rejected']),
});

export const SharedFileChangedPayload = z.strictObject({
  file: Path,
  oldHash: Name.nullable(),
  newHash: Name.nullable(),
});
