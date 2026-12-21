import { AGENT_API_PATH, VaultListResult } from '@taube-bot/agent-api/contracts';
import { AgentVaultEntry, VAULT_ENTRY_TYPES, VAULT_LIMITS } from '@taube-bot/vault/contracts';
import type { ApiClient } from '../api-client';
import { WHO, type Command } from '../command';
import {
  isSet,
  requireOption,
  valueOf,
  valuesOf,
  type OptionSpec,
  type ParsedArguments,
} from '../options';
import { succeed, usageError, type Outcome } from '../outcome';

const VAULT = AGENT_API_PATH.vault;
const entryPath = (name: string | undefined) => `${VAULT}/${encodeURIComponent(name ?? '')}`;

const RULE_OPTIONS: readonly OptionSpec[] = [
  { name: 'description', value: 'TEXT', description: 'What the entry is for.' },
  { name: 'type', value: 'TYPE', description: `One of ${VAULT_ENTRY_TYPES.join(', ')}.` },
  { name: 'host', value: 'HOST', description: 'The host the secret belongs to, e.g. github.com.' },
  {
    name: 'program',
    value: 'NAME',
    repeatable: true,
    description: `A program that may use the secret (at most ${VAULT_LIMITS.programs}); no shells or interpreters.`,
  },
  {
    name: 'open-field',
    value: 'NAME=VALUE',
    repeatable: true,
    description: `A field that is no secret, e.g. a user name (at most ${VAULT_LIMITS.openFields}).`,
  },
];

/** `NAME=VALUE` pairs of `--open-field` as the object the API takes. */
function openFieldsOf(pairs: readonly string[]): Outcome<Record<string, string>> {
  const fields: Record<string, string> = {};
  for (const pair of pairs) {
    const at = pair.indexOf('=');
    if (at < 1) return usageError(`--open-field needs NAME=VALUE, got "${pair}"`);
    fields[pair.slice(0, at)] = pair.slice(at + 1);
  }
  return succeed(fields);
}

/** The fields both commands take; an option that is not given stays out of the body. */
function ruleFields(args: ParsedArguments) {
  const programs = valuesOf(args, 'program');
  return {
    ...(isSet(args, 'description') && { description: valueOf(args, 'description') }),
    ...(isSet(args, 'type') && { type: valueOf(args, 'type') }),
    ...(isSet(args, 'host') && { host: valueOf(args, 'host') }),
    ...(programs.length > 0 && { programs: [...programs] }),
  };
}

async function create(args: ParsedArguments, api: ApiClient): Promise<Outcome> {
  const name = requireOption(args, 'name');
  const type = requireOption(args, 'type');
  const secretFields = valuesOf(args, 'secret-field');
  if (!name.ok) return name;
  if (!type.ok) return type;
  const openFields = openFieldsOf(valuesOf(args, 'open-field'));
  if (!openFields.ok) return openFields;
  const body = {
    programs: [],
    ...ruleFields(args),
    name: name.value,
    openFields: openFields.value,
    secretFields: [...secretFields],
  };
  return api.call({ method: 'POST', path: VAULT, body }, AgentVaultEntry);
}

async function update(args: ParsedArguments, api: ApiClient): Promise<Outcome> {
  const openFields = openFieldsOf(valuesOf(args, 'open-field'));
  if (!openFields.ok) return openFields;
  const clear = {
    ...(isSet(args, 'clear-host') && { host: null }),
    ...(isSet(args, 'clear-programs') && { programs: [] }),
    ...((isSet(args, 'clear-open-fields') || isSet(args, 'open-field')) && {
      openFields: openFields.value,
    }),
  };
  const body = { ...ruleFields(args), ...clear };
  const path = entryPath(args.positionals[0]);
  return api.call({ method: 'PATCH', path, body }, AgentVaultEntry);
}

export const vaultCommands: readonly Command[] = [
  {
    path: ['vault', 'list'],
    summary:
      'List the vault entries assigned to this agent, with their state. Never a secret value.',
    who: WHO.everyAgent,
    spec: { options: [], positionals: [] },
    run: (_args, api) => api.call({ method: 'GET', path: VAULT }, VaultListResult),
  },
  {
    path: ['vault', 'get'],
    summary: 'Show one assigned vault entry with its state. Never a secret value.',
    who: WHO.everyAgent,
    spec: { options: [], positionals: ['NAME'] },
    run: (args, api) =>
      api.call({ method: 'GET', path: entryPath(args.positionals[0]) }, AgentVaultEntry),
  },
  {
    path: ['vault', 'create'],
    summary:
      'Ask for a vault entry. The user sets the secret values in the app; you name the secret fields only.',
    who: WHO.everyAgent,
    spec: {
      positionals: [],
      options: [
        { name: 'name', value: 'NAME', description: 'Unique name of the entry, e.g. github.' },
        {
          name: 'secret-field',
          value: 'NAME',
          repeatable: true,
          description: `A secret field the user fills, e.g. pat (at least one, at most ${VAULT_LIMITS.secretFields}).`,
        },
        ...RULE_OPTIONS,
      ],
    },
    run: create,
  },
  {
    path: ['vault', 'update'],
    summary:
      'Change an entry: the description at any time, host, type, programs and open fields only until the user set a value.',
    who: WHO.everyAgent,
    spec: {
      positionals: ['NAME'],
      options: [
        ...RULE_OPTIONS,
        { name: 'clear-host', description: 'Remove the host.' },
        { name: 'clear-programs', description: 'Remove every program.' },
        { name: 'clear-open-fields', description: 'Remove every open field.' },
      ],
    },
    run: update,
  },
];
