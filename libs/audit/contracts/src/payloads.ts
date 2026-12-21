import { brandedId, VaultEntryId } from '@taube-bot/shared/contracts';
import { z } from 'zod';

// Payloads per event type (spec §6). Every schema is strict: a field that is not listed,
// such as a secret value, is rejected instead of being stored (spec §5.4).

/** ID that `vault run` gets from the server; pairs "started" with "finished" or "interrupted". */
export const VaultRunId = brandedId('VaultRunId');
export type VaultRunId = z.infer<typeof VaultRunId>;

const Name = z.string().min(1);

/** Host, type and programs of a vault entry (spec §5.2). */
export const AuditedVaultRules = z.strictObject({
  type: z.enum(['cli-token', 'web-login']),
  host: Name.nullable(),
  programs: z.array(Name),
});
export type AuditedVaultRules = z.infer<typeof AuditedVaultRules>;

export const CreatedPayload = z.strictObject({
  name: Name,
  description: z.string(),
  /** Non-secret fields with their values, e.g. a user name. */
  openFields: z.record(z.string(), z.string()),
  /** Names of the secret fields; their values never reach the audit. */
  secretFields: z.array(Name),
  rules: AuditedVaultRules,
});

const FieldChange = z.strictObject({
  field: Name,
  before: z.string().nullable(),
  after: z.string().nullable(),
});
export const ChangedPayload = z.strictObject({ changes: z.array(FieldChange).min(1) });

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

export const QueriedPayload = z.strictObject({
  turnId: Name,
  queries: z.array(VaultQuery).min(1),
});

/** `entry.field` of `--stdin`, by name as `vault run` names it. */
const SecretRef = { entry: Name, field: Name };

/** The command as `vault run` asked for it: names of variables and fields, never values. */
const RunCommand = {
  argv: z.array(z.string()).min(1),
  cwd: z.string(),
  env: z.array(z.strictObject({ variable: Name, ...SecretRef })),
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
  content: z.string(),
  decision: z.enum(['accepted', 'rejected']),
});

export const SharedFileChangedPayload = z.strictObject({
  file: Name,
  oldHash: Name.nullable(),
  newHash: Name.nullable(),
});
