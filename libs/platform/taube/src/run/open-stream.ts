import { ok } from '@taube-bot/shared/contracts';
import type { TaubeResult } from '../result';
import { openExec, type Command, type Launcher } from './execute';
import { stdoutLines } from './lines';
import { parsedItems, type LineParser, type TaubeStreamItem } from './stream';

export interface TaubeStream<Value> {
  readonly items: AsyncIterable<TaubeStreamItem<Value>>;
  /**
   * Ends the Taube process in the container. Aborting the `signal` only closes the
   * connection; the process keeps running until it ends by itself or is killed here.
   */
  stop(): Promise<void>;
}

/**
 * Starts a long-running command and reads its stdout lines with `parser`. Each stream
 * needs its own parser (the delta parser counts lines).
 */
export async function openStream<Value>(
  launcher: Launcher,
  command: Command,
  parser: LineParser<Value>,
  signal?: AbortSignal,
): Promise<TaubeResult<TaubeStream<Value>>> {
  const opened = await openExec(launcher, command, signal);
  if (!opened.ok) return opened;
  const session = opened.value;
  return ok({
    items: parsedItems(stdoutLines(session.frames), parser),
    stop: async () => {
      await session.kill();
    },
  });
}
