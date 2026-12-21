import type { TurnDelta } from '@losoft/taube/contract';
import type {
  LauncherClientErrorCode,
  LauncherClientResult,
} from '@taube-bot/platform/launcher-client';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import { TAUBE_ERROR } from '../error-codes.constants';
import type { DeltaLine } from '../parse/deltas';
import type { ParseResult } from '../parse/json';
import type { LineItem } from './lines';

type StreamFailure = typeof TAUBE_ERROR.invalidOutput | typeof TAUBE_ERROR.deltaGap;

/**
 * What a long-running Taube command yields. `invalid` ends the stream: a line that does
 * not parse, or a skipped sequence number, means the reader's state can no longer be
 * trusted, and Taube says to restart the command then (it opens with a full snapshot).
 * A line over the length cap is `invalid` too. Otherwise the last item is `exit` or `error`.
 */
export type TaubeStreamItem<Value> =
  | { readonly type: 'value'; readonly value: Value }
  | {
      readonly type: 'invalid';
      readonly code: StreamFailure;
      /** The kill of the Taube process, which `openStream` always sets; a failed kill is visible here. */
      readonly kill?: LauncherClientResult<undefined>;
    }
  | { readonly type: 'exit'; readonly exitCode: number; readonly stderr: string }
  | {
      readonly type: 'error';
      readonly code: LauncherClientErrorCode;
      /** Set by `openStream`, like the one of `invalid`: the process is killed after a launcher error. */
      readonly kill?: LauncherClientResult<undefined>;
    };

/** A parser that gives undefined for a line type to skip. */
export type LineParser<Value> = (line: string) => Result<Value | undefined, StreamFailure>;

export async function* parsedItems<Value>(
  items: AsyncIterable<LineItem>,
  parse: LineParser<Value>,
): AsyncGenerator<TaubeStreamItem<Value>> {
  for await (const item of items) {
    if (item.type === 'too-long') return yield { type: 'invalid', code: TAUBE_ERROR.invalidOutput };
    if (item.type !== 'line') {
      yield item;
      continue;
    }
    const parsed = parse(item.text);
    if (!parsed.ok) return yield { type: 'invalid', code: parsed.code };
    if (parsed.value !== undefined) yield { type: 'value', value: parsed.value };
  }
}

/**
 * Checks the sequence of delta lines: the first has `seq` 0 and every line after it counts
 * one up, a skipped line type included. Any other number is a gap.
 */
export function inSequence(parse: (line: string) => ParseResult<DeltaLine>): LineParser<TurnDelta> {
  let expected = 0;
  return (line) => {
    const parsed = parse(line);
    if (!parsed.ok) return parsed;
    if (parsed.value.seq !== expected) return err(TAUBE_ERROR.deltaGap);
    expected += 1;
    return ok(parsed.value.delta);
  };
}
