import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const VAULT_ERROR = {
  /** No such entry, or none assigned to the asking agent (spec §5.1 rule 1). */
  notFound: 'vault.not-found',
  /** Entry names are unique (spec §5.2). */
  nameTaken: 'vault.name-taken',
  /** An open field cannot take the name of one of the entry's secret fields. */
  fieldNameTaken: 'vault.field-name-taken',
  /** The entry has no secret field of this name. */
  fieldNotFound: 'vault.field-not-found',
  /** A secret field has no value yet ("Wert fehlt", spec §5.2). */
  valueMissing: 'vault.value-missing',
  /** A value was sealed with a vault key the server no longer has; the user sets it again (§5.4). */
  keyLost: 'vault.key-lost',
  /** `vault.key` is missing or unreadable; the vault cannot seal or open values. */
  keyMissing: 'vault.key-missing',
  /** A stored value does not decrypt: it was changed or belongs to another entry or field. */
  decryptFailed: 'vault.decrypt-failed',
  /**
   * The rules or open fields changed after the app showed them; the user reviews them again
   * before a value is sealed under them.
   */
  rulesChanged: 'vault.rules-changed',
  /** After a value was set, only the user changes host, type, programs and open fields (E17). */
  rulesLocked: 'vault.rules-locked',
  /** Only the user adds a shell or interpreter to the program list (spec §5.2). */
  interpreterNotAllowed: 'vault.interpreter-not-allowed',
  /** The user adds a shell or interpreter without confirming the warning. */
  interpreterNeedsConfirmation: 'vault.interpreter-needs-confirmation',
  /** The agent already has 50 entries (spec §5.2). */
  entryLimit: 'vault.entry-limit',
  /** The agent created 10 entries within 24 hours (spec §5.2). */
  dailyLimit: 'vault.daily-limit',
  /** Only a requested entry can be rejected. */
  notRequested: 'vault.not-requested',
  /** An assignment names an agent that does not exist. */
  agentNotFound: 'vault.agent-not-found',
  /** `vault run`: the base name of argv[0] is not on the program list of every entry used (§5.3). */
  programNotAllowed: 'vault.program-not-allowed',
  /** `vault run`: the command hits the blocklist, a guard against mistakes only (§5.3). */
  commandBlocked: 'vault.command-blocked',
  /** `vault run`: an argument names a URL whose host is not the host of an entry used. */
  hostNotAllowed: 'vault.host-not-allowed',
  /** `vault run`: the command is over `AUDIT_LIMITS`, so the audit could not record it whole. */
  commandTooLong: 'vault.command-too-long',
  /** `vault run`: the agent runs `VAULT_RUN_LIMITS.concurrentPerAgent` commands already. */
  runLimit: 'vault.run-limit',
  /** `vault run`: no launcher, or the agent's container does not run. */
  runUnavailable: 'vault.run-unavailable',
  /** `vault run`: the launcher failed while the program ran; its exit code is unknown. */
  runFailed: 'vault.run-failed',
  /** `vault run`: the server stopped the program at its time limit (§5.3). */
  runTimeout: 'vault.run-timeout',
} as const satisfies ErrorCatalog<'vault'>;

export type VaultErrorCode = ErrorCode<typeof VAULT_ERROR>;
