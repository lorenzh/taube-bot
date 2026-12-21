/** Kinds of entries (spec §5.2). */
export const VAULT_ENTRY_TYPES = ['cli-token', 'web-login'] as const;

/** State of an entry (spec §5.2); only the server changes it. */
export const VAULT_ENTRY_STATE = {
  /** An agent or the user created the entry; a secret value is still missing. */
  requested: 'requested',
  /** Every secret field holds a value. */
  set: 'set',
  /** The user turned the agent's request down. */
  rejected: 'rejected',
} as const;

export const VAULT_ENTRY_STATES = [
  VAULT_ENTRY_STATE.requested,
  VAULT_ENTRY_STATE.set,
  VAULT_ENTRY_STATE.rejected,
] as const;

/** What `vault run` passes back to the agent (spec §5.2, §5.3, E69). */
export const OUTPUT_MODE = {
  /** Output with every secret value masked; the default. */
  masked: 'masked',
  /** stdout and stderr are dropped; the agent learns the exit code only. */
  exitCodeOnly: 'exit-code-only',
} as const;

export const OUTPUT_MODES = [OUTPUT_MODE.masked, OUTPUT_MODE.exitCodeOnly] as const;

/**
 * Shells and interpreters (spec §5.2). Only the user puts them on an entry's program list,
 * and only with an explicit confirmation; the app warns before it sends one.
 */
export const INTERPRETERS = [
  'sh',
  'bash',
  'zsh',
  'dash',
  'env',
  'python',
  'node',
  'bun',
  'perl',
] as const;

/**
 * Names that a field cannot take, because the audit records changes of these entry
 * attributes under the same names as changes of open fields.
 */
export const RESERVED_FIELD_NAMES = ['name', 'description', 'output-mode'] as const;

/**
 * Caps of the vault. Every cap that reaches the audit stays at or below `AUDIT_LIMITS`, so
 * the audit never refuses an event that the vault accepted.
 */
export const VAULT_LIMITS = {
  /** Spec §5.2: entries assigned to one agent. */
  entriesPerAgent: 50,
  /** Spec §5.2: entries one agent creates within 24 hours. */
  newEntriesPerAgentPerDay: 10,
  /** Characters of an entry or field name. */
  name: 64,
  /** Characters of a description (`AUDIT_LIMITS.fieldValue`). */
  description: 4096,
  /** Characters of a host name (DNS limit). */
  host: 253,
  /** Programs of one entry. */
  programs: 32,
  /** Characters of one program name. */
  program: 64,
  /** Open fields of one entry. */
  openFields: 16,
  /** Characters of an open field's value. */
  openFieldValue: 1024,
  /** Secret fields of one entry. */
  secretFields: 16,
  /** UTF-8 bytes of one secret value, such as a token or a key file. */
  secretValueBytes: 64 * 1024,
} as const;
