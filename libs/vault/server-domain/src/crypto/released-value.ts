const REDACTED = '[vault value]';

/**
 * A decrypted value on its way into the process `vault run` starts (spec §5.1 rule 5).
 * Only `reveal()` gives the plain text. String conversion, JSON and `console.log` show a
 * placeholder, so a value that reaches a log line, an audit payload or a response by
 * mistake shows up as `[vault value]` instead of the secret.
 */
export class ReleasedValue {
  readonly #plain: string;

  constructor(plain: string) {
    this.#plain = plain;
  }

  /** The plain value, for the launcher's `exec` environment or stdin only. */
  reveal(): string {
    return this.#plain;
  }

  toString(): string {
    return REDACTED;
  }

  toJSON(): string {
    return REDACTED;
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return REDACTED;
  }
}
