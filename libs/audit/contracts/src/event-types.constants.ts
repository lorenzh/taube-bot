/** Event types of the audit (spec §6), one per row of its table. */
export const AUDIT_EVENT_TYPE = {
  /** A vault entry was created, by an agent or the user. */
  created: 'created',
  /** Fields of an entry other than its rules changed. */
  changed: 'changed',
  /** Host, type or programs of an entry changed. */
  rulesChanged: 'rules-changed',
  /** The user set or replaced a secret value; only that and when, never the value. */
  valueSet: 'value-set',
  /** The user rejected an agent's request for an entry. */
  requestRejected: 'request-rejected',
  assigned: 'assigned',
  revoked: 'revoked',
  deleted: 'deleted',
  /** An agent's `ta vault get/create/update` calls that the vault refused, bundled per turn. */
  refused: 'refused',
  /** `ta vault list/get` calls, bundled per turn. */
  queried: 'queried',
  runStarted: 'run-started',
  runFinished: 'run-finished',
  /** A run "started" without "finished" when the server started again (spec §2.4 step 6). */
  runInterrupted: 'run-interrupted',
  runRejected: 'run-rejected',
  /** A proposal of Taube was accepted or rejected (spec §4.3). */
  proposal: 'proposal',
  /** A file shared between containers changed (spec §3.3). */
  sharedFileChanged: 'shared-file-changed',
} as const;

/** The only actor that is not an agent. */
export const USER_ACTOR = 'user';
