import type { ExecSession, LauncherClientResult } from '@taube-bot/platform/launcher-client';
import { ok } from '@taube-bot/shared/contracts';
import type { TaubeResult } from '../result';
import { openExec, type Command, type Launcher } from './execute';
import { stdoutLines } from './lines';
import { parsedItems, type LineParser, type TaubeStreamItem } from './stream';

export interface TaubeStream<Value> {
  readonly items: AsyncIterable<TaubeStreamItem<Value>>;
  /**
   * Ends the Taube process in the container and gives the launcher's answer. Aborting the
   * `signal` only closes the connection; the process keeps running until it ends by itself
   * or is killed.
   */
  stop(): Promise<LauncherClientResult<undefined>>;
}

/**
 * Kills the process on every abnormal end: an `invalid` item or a launcher `error` (their `kill`
 * field carries the answer; a bad frame leaves the process running), or a reader that stops early or aborts, who no longer listens for an answer.
 */
async function* killedOnAbnormalEnd<Value>(
  items: AsyncIterable<TaubeStreamItem<Value>>,
  session: ExecSession,
): AsyncGenerator<TaubeStreamItem<Value>> {
  let ended = false;
  try {
    for await (const item of items) {
      if (item.type === 'invalid' || item.type === 'error') {
        ended = true;
        yield { ...item, kill: await session.kill() };
        return;
      }
      ended = item.type === 'exit';
      yield item;
    }
  } finally {
    if (!ended) await session.kill();
  }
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
    items: killedOnAbnormalEnd(parsedItems(stdoutLines(session.frames), parser), session),
    stop: () => session.kill(),
  });
}
