import { MARKDOWN_PIECE_CHARS } from '@taube-bot/shared/contracts/markdown-worker';
import type { Token } from 'marked';
import { createMarkdownEngine } from './markdown-engine';

const engine = createMarkdownEngine();

/**
 * Markdown as HTML in pieces of whole blocks, each covering at least `MARKDOWN_PIECE_CHARS` of
 * the source (the last one may be shorter). The page sanitizes and inserts one piece at a time
 * and stays responsive in between. Runs in the worker; the output is still untrusted.
 */
export function renderPieces(markdown: string): string[] {
  const pieces: string[] = [];
  let group: Token[] = [];
  let size = 0;
  for (const token of engine.lexer(markdown)) {
    group.push(token);
    size += token.raw.length;
    if (size >= MARKDOWN_PIECE_CHARS) {
      pieces.push(engine.parser(group));
      group = [];
      size = 0;
    }
  }
  if (group.length > 0) pieces.push(engine.parser(group));
  return pieces;
}
