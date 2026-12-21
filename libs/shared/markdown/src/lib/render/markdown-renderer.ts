import type { Tokens } from 'marked';
import { escapeHtml } from './html-escape';
import { isSafeLink } from './link-policy';

/**
 * The renderer methods that differ from marked's: nothing the agent writes becomes markup
 * beyond what Markdown itself means. The page sanitizes the result again; these methods keep
 * the worker's answer harmless on its own and decide what the user sees instead.
 */
export const safeRenderer = {
  /** Raw HTML shows as the text the agent wrote. */
  html({ text, block }: Tokens.HTML | Tokens.Tag): string {
    const escaped = escapeHtml(text);
    return block ? `<pre><code>${escaped}</code></pre>\n` : escaped;
  },
  /** An image is never loaded: it shows as a link to its address, or as its alternative text. */
  image({ href, text, title }: Tokens.Image): string {
    const label = escapeHtml(text);
    if (!isSafeLink(href)) return label;
    const name = label === '' ? escapeHtml(href) : label;
    return `<a href="${escapeHtml(href)}"${titleAttribute(title)}>${name}</a>`;
  },
  /** A task list shows its state as text; no form control enters the page. */
  checkbox({ checked }: Tokens.Checkbox): string {
    return checked ? '[x] ' : '[ ] ';
  },
};

export function titleAttribute(title: string | null | undefined): string {
  return title ? ` title="${escapeHtml(title)}"` : '';
}
