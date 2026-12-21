import type { ExecClientFrame, LauncherClientErrorCode } from '@taube-bot/platform/launcher-client';

/** How much stderr is kept for a failure message: the end, where Taube prints the cause. */
export const MAX_STDERR_CHARS = 16_384;

/**
 * Longest line accepted, in characters. A snapshot line holds a whole conversation, so the
 * cap is generous; it only keeps a hostile or broken process from filling the server's memory.
 */
export const MAX_LINE_CHARS = 4 * 1024 * 1024;

/** What a running Taube command yields: its stdout lines, then how it ended. */
export type LineItem =
  | { readonly type: 'line'; readonly text: string }
  /** A line grew past `MAX_LINE_CHARS` without a newline; the iteration ends. */
  | { readonly type: 'too-long' }
  | { readonly type: 'exit'; readonly exitCode: number; readonly stderr: string }
  | { readonly type: 'error'; readonly code: LauncherClientErrorCode };

/**
 * The non-blank stdout lines of an exec, whatever way the launcher cuts its output into
 * frames, then one last `exit` or `error`. A final line without a newline is handed on.
 * A line over `MAX_LINE_CHARS` ends it with `too-long`, without reading further.
 * When the caller aborts, the iteration ends without a last item.
 */
export async function* stdoutLines(
  frames: AsyncIterable<ExecClientFrame>,
): AsyncGenerator<LineItem> {
  const state: State = { pending: '', stderr: '' };
  for await (const frame of frames) {
    for (const item of itemsOf(state, frame)) {
      yield item;
      if (item.type === 'too-long') return;
    }
  }
}

interface State {
  /** The start of a line whose newline has not arrived. */
  pending: string;
  stderr: string;
}

function itemsOf(state: State, frame: ExecClientFrame): LineItem[] {
  if (frame.type === 'error') return [{ type: 'error', code: frame.code }];
  if (frame.type === 'exit') {
    const last: LineItem[] =
      state.pending.trim() === '' ? [] : [{ type: 'line', text: state.pending }];
    return [...last, { type: 'exit', exitCode: frame.exitCode, stderr: state.stderr }];
  }
  if (frame.stream === 'stderr') {
    state.stderr = (state.stderr + frame.data).slice(-MAX_STDERR_CHARS);
    return [];
  }
  const parts = (state.pending + frame.data).split('\n');
  state.pending = parts.pop() ?? '';
  const lines = parts.filter((part) => part.trim() !== '');
  const items = lines.map((text): LineItem => ({ type: 'line', text }));
  return state.pending.length > MAX_LINE_CHARS ? [{ type: 'too-long' }] : items;
}
