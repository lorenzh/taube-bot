/**
 * Size limits of event payloads. They are generous: the audit stores a command whole
 * (spec §6) and never cuts it. `vault run` (T72) does not run a command over a limit; its
 * "run-rejected" event has the reason `COMMAND_TOO_LONG` and only the program as `argv`.
 */
export const AUDIT_LIMITS = {
  /** Items of `argv`. */
  argvItems: 1024,
  /** UTF-8 bytes of all `argv` items together. */
  argvBytes: 64 * 1024,
  /** Characters of a path, such as `cwd` or a shared file. */
  path: 4096,
  /** Names: entries, fields, variables, reasons, IDs. */
  name: 256,
  /** Open fields of one entry. */
  openFields: 64,
  /** Items of other lists: programs, secret fields, `--env` bindings, queries of a turn. */
  listItems: 256,
  /** Characters of one field value, such as an open field or a description. */
  fieldValue: 4096,
  /** Characters of a proposal's fields or diff (instruction files are at most 16 KB). */
  proposalContent: 256 * 1024,
} as const;

/** Reason of a "run-rejected" event for a command over `AUDIT_LIMITS`. */
export const COMMAND_TOO_LONG = 'command-too-long';
