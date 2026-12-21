import type { ExecClientFrame, LauncherClientErrorCode } from '@taube-bot/platform/launcher-client';

/** How much stderr is kept for a failure message: the end, where Taube prints the cause. */
export const MAX_STDERR_CHARS = 16_384;

/** What a running Taube command yields: its stdout lines, then how it ended. */
export type LineItem =
  | { readonly type: 'line'; readonly text: string }
  | { readonly type: 'exit'; readonly exitCode: number; readonly stderr: string }
  | { readonly type: 'error'; readonly code: LauncherClientErrorCode };

/**
 * The non-blank stdout lines of an exec, whatever way the launcher cuts its output into
 * frames, then one last `exit` or `error`. A final line without a newline is handed on.
 * When the caller aborts, the iteration ends without a last item.
 */
export async function* stdoutLines(
  frames: AsyncIterable<ExecClientFrame>,
): AsyncGenerator<LineItem> {
  let pending = '';
  let stderr = '';
  for await (const frame of frames) {
    if (frame.type === 'output' && frame.stream === 'stderr') {
      stderr = (stderr + frame.data).slice(-MAX_STDERR_CHARS);
    } else if (frame.type === 'output') {
      const parts = (pending + frame.data).split('\n');
      pending = parts.pop() ?? '';
      for (const text of parts.filter((part) => part.trim() !== '')) yield { type: 'line', text };
    } else if (frame.type === 'exit') {
      if (pending.trim() !== '') yield { type: 'line', text: pending };
      yield { type: 'exit', exitCode: frame.exitCode, stderr };
    } else {
      yield { type: 'error', code: frame.code };
    }
  }
}
