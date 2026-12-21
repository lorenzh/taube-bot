import * as z from 'zod';
import {
  Description,
  EntryName,
  FieldName,
  Host,
  OpenFields,
  OutputMode,
  Programs,
  RulesHash,
  SecretFieldNames,
  SecretValue,
  VaultEntryType,
} from './entry';
import { OUTPUT_MODE, VAULT_LIMITS } from './vault.constants';

const hasDistinctFieldNames = ({
  openFields,
  secretFields,
}: {
  openFields: OpenFields;
  secretFields: readonly string[];
}) => secretFields.every((name) => !Object.hasOwn(openFields, name));

const DISTINCT_FIELDS = {
  message: 'open and secret fields need distinct names',
  path: ['secretFields'],
};

const hasChange = (input: object) => Object.keys(input).length > 0;

const ENTRY_FIELDS = {
  name: EntryName,
  description: Description.default(''),
  type: VaultEntryType,
  host: Host.nullable().default(null),
  programs: Programs,
  openFields: OpenFields.default({}),
  /** Names only: no request of an agent carries a secret value (spec §5.1 rule 3). */
  secretFields: SecretFieldNames,
};

/** `ta vault create` (spec §5.2): an agent asks for an entry; it starts `requested`. */
export const AgentCreateEntryInput = z
  .strictObject(ENTRY_FIELDS)
  .refine(hasDistinctFieldNames, DISTINCT_FIELDS);
export type AgentCreateEntryInput = z.infer<typeof AgentCreateEntryInput>;

/**
 * `ta vault update` (spec §5.2). The description always; host, type, programs and open
 * fields only until a value is set (E17). `openFields` replaces all open fields.
 */
export const AgentUpdateEntryInput = z
  .strictObject({
    description: Description.optional(),
    type: VaultEntryType.optional(),
    host: Host.nullable().optional(),
    programs: Programs.optional(),
    openFields: OpenFields.optional(),
  })
  .refine(hasChange, 'nothing to change');
export type AgentUpdateEntryInput = z.infer<typeof AgentUpdateEntryInput>;

/** Confirms the app's warning about a shell or interpreter on the program list (spec §5.2). */
const confirmInterpreters = z.boolean().optional();

/** `POST /api/vault`: the user creates an entry; values follow with `PUT …/values`. */
export const UserCreateEntryInput = z
  .strictObject({
    ...ENTRY_FIELDS,
    outputMode: OutputMode.default(OUTPUT_MODE.masked),
    confirmInterpreters,
  })
  .refine(hasDistinctFieldNames, DISTINCT_FIELDS);
export type UserCreateEntryInput = z.infer<typeof UserCreateEntryInput>;

/** `PATCH /api/vault/:id`: the user changes any field but the secret ones. */
export const UserUpdateEntryInput = z
  .strictObject({
    name: EntryName.optional(),
    description: Description.optional(),
    type: VaultEntryType.optional(),
    host: Host.nullable().optional(),
    programs: Programs.optional(),
    openFields: OpenFields.optional(),
    outputMode: OutputMode.optional(),
    confirmInterpreters,
  })
  .refine(({ confirmInterpreters: _, ...changes }) => hasChange(changes), 'nothing to change');
export type UserUpdateEntryInput = z.infer<typeof UserUpdateEntryInput>;

/** `PUT /api/vault/:id/values`: the user sets or replaces secret values (spec §5.1 rule 3, 4). */
export const SetValuesInput = z.strictObject({
  /**
   * `rulesHash` of the entry as the app showed it. A value is sealed only under the
   * description, type, host, programs and open fields the user saw; any change since then is `vault.rules-changed`.
   */
  rulesHash: RulesHash,
  values: z
    .record(FieldName, SecretValue)
    .refine((values) => hasChange(values), 'no value')
    .refine((values) => Object.keys(values).length <= VAULT_LIMITS.secretFields, 'too many'),
});
export type SetValuesInput = z.infer<typeof SetValuesInput>;
