import { AuditActor } from '@taube-bot/audit/contracts';
import { AgentId, VaultEntryId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { utf8Length } from './utf8-length';
import {
  OUTPUT_MODES,
  RESERVED_FIELD_NAMES,
  VAULT_ENTRY_STATES,
  VAULT_ENTRY_TYPES,
  VAULT_LIMITS,
} from './vault.constants';

// `vault run --env VAR=entry.field` names a value by entry and field, so neither name may
// hold a dot (spec §5.3).
const NAME_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;
const PROGRAM_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]*$/;
const HOST_PATTERN = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*$/;

const isReserved = (name: string) => (RESERVED_FIELD_NAMES as readonly string[]).includes(name);
const isUnique = (items: readonly string[]) => new Set(items).size === items.length;

export const VaultEntryType = z.enum(VAULT_ENTRY_TYPES);
export type VaultEntryType = z.infer<typeof VaultEntryType>;

export const VaultEntryState = z.enum(VAULT_ENTRY_STATES);
export type VaultEntryState = z.infer<typeof VaultEntryState>;

export const OutputMode = z.enum(OUTPUT_MODES);
export type OutputMode = z.infer<typeof OutputMode>;

/** Unique name of an entry, e.g. `github`. */
export const EntryName = z.string().max(VAULT_LIMITS.name).regex(NAME_PATTERN);

/** Name of an open or secret field, e.g. `user` or `pat`. */
export const FieldName = z
  .string()
  .max(VAULT_LIMITS.name)
  .regex(NAME_PATTERN)
  .refine((name) => !isReserved(name), 'reserved field name');

export const Description = z.string().max(VAULT_LIMITS.description);

/** Host the value belongs to, e.g. `github.com`; stored in lower case. */
export const Host = z.string().trim().toLowerCase().max(VAULT_LIMITS.host).regex(HOST_PATTERN);

/** A program's base name as `vault run` compares it with argv[0], e.g. `gh`; never a path. */
export const ProgramName = z.string().max(VAULT_LIMITS.program).regex(PROGRAM_PATTERN);

export const Programs = z
  .array(ProgramName)
  .max(VAULT_LIMITS.programs)
  .refine(isUnique, 'programs must be unique');

/** Non-secret fields with their values, e.g. a user name. */
export const OpenFields = z
  .record(FieldName, z.string().max(VAULT_LIMITS.openFieldValue))
  .refine((fields) => Object.keys(fields).length <= VAULT_LIMITS.openFields, 'too many fields');
export type OpenFields = z.infer<typeof OpenFields>;

/** Names of the secret fields; at least one, since the entry exists for a secret. */
export const SecretFieldNames = z
  .array(FieldName)
  .min(1)
  .max(VAULT_LIMITS.secretFields)
  .refine(isUnique, 'secret fields must be unique');

/** A UTF-16 surrogate without its pair; `u` mode matches only unpaired ones. */
const LONE_SURROGATE = /\p{Cs}/u;

/** A secret value as the user types it in the app; never empty, always well-formed Unicode. */
export const SecretValue = z
  .string()
  .min(1)
  .refine((value) => !LONE_SURROGATE.test(value), 'value is not well-formed Unicode')
  .refine((value) => utf8Length(value) <= VAULT_LIMITS.secretValueBytes, 'value too large');

/** Host, type and programs (spec §5.2): what `vault run` checks. */
export const VaultRules = z.strictObject({
  type: VaultEntryType,
  host: Host.nullable(),
  programs: Programs,
});
export type VaultRules = z.infer<typeof VaultRules>;

/** SHA-256 (hex) of type, host, programs and open fields of an entry. */
export const RulesHash = z.string().regex(/^[0-9a-f]{64}$/);

/** A secret field as anybody sees it: whether it holds a value, never the value (spec §5.1). */
export const SecretFieldStatus = z.strictObject({
  name: FieldName,
  isSet: z.boolean(),
  /** When the user set the value, UTC; `null` while unset. */
  setAt: z.iso.datetime().nullable(),
  /** The value was sealed with a vault key the server no longer has; set it again (§5.4). */
  keyLost: z.boolean(),
});
export type SecretFieldStatus = z.infer<typeof SecretFieldStatus>;

/** An entry as the app shows it. It has no field that could carry a secret value. */
export const VaultEntry = z.strictObject({
  id: VaultEntryId,
  name: EntryName,
  description: Description,
  ...VaultRules.shape,
  openFields: OpenFields,
  secretFields: z.array(SecretFieldStatus),
  state: VaultEntryState,
  outputMode: OutputMode,
  createdBy: AuditActor,
  /** The agent that created the entry was deleted; the user decides about it (spec §9.1). */
  orphaned: z.boolean(),
  /** At least one value was sealed with a lost vault key; the app lists such entries (§5.4). */
  keyLost: z.boolean(),
  /** Sent back with `PUT …/values`, so a value is sealed only under the rules the user saw. */
  rulesHash: RulesHash,
  assignedTo: z.array(AgentId),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type VaultEntry = z.infer<typeof VaultEntry>;

/** An entry as `ta vault list/get` shows it to an assigned agent (spec §4.2). */
export const AgentVaultEntry = VaultEntry.omit({
  createdBy: true,
  orphaned: true,
  rulesHash: true,
  assignedTo: true,
  createdAt: true,
  updatedAt: true,
});
export type AgentVaultEntry = z.infer<typeof AgentVaultEntry>;
