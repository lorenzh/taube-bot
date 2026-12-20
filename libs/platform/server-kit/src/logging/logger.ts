import type { Clock } from '../clock/clock';

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Extra fields of one log line. */
export type LogFields = Readonly<Record<string, unknown>>;

/**
 * Structured logger: one JSON object per line with `level`, `time` (UTC, ISO 8601),
 * `msg` and the given fields (spec §10.4).
 *
 * Never pass environment variables, agent tokens, stdin or secret values, not even
 * as a field or inside an error message: the logger cannot tell secrets from other
 * data and writes whatever it is given. It has no API that reads the environment.
 */
export interface Logger {
  debug(msg: string, fields?: LogFields): void;
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

export interface LoggerOptions {
  /** Lines below this level are dropped. */
  readonly level: LogLevel;
  readonly clock: Clock;
  /** Receives one line without a trailing newline. */
  readonly write: (line: string) => void;
}

/** `JSON.stringify` turns an Error into `{}`; keep what helps to find the cause. */
function serializeValue(_key: string, value: unknown): unknown {
  return value instanceof Error ? { name: value.name, message: value.message } : value;
}

/** `JSON.stringify` throws on a cyclic object or a BigInt; a log call must never fail the caller. */
function serializeLine(line: object, core: object): string {
  try {
    return JSON.stringify(line, serializeValue);
  } catch {
    return JSON.stringify({ ...core, logError: 'fields could not be serialized' });
  }
}

export function createLogger({ level, clock, write }: LoggerOptions): Logger {
  const threshold = LOG_LEVELS.indexOf(level);
  const log = (lineLevel: LogLevel, msg: string, fields: LogFields = {}): void => {
    if (LOG_LEVELS.indexOf(lineLevel) < threshold) {
      return;
    }
    const core = { level: lineLevel, time: clock.now().toISOString(), msg };
    // The core keys come first in the line and are set again last, so a field cannot overwrite them.
    write(serializeLine({ ...core, ...fields, ...core }, core));
  };
  return {
    debug: (msg, fields) => log('debug', msg, fields),
    info: (msg, fields) => log('info', msg, fields),
    warn: (msg, fields) => log('warn', msg, fields),
    error: (msg, fields) => log('error', msg, fields),
  };
}
