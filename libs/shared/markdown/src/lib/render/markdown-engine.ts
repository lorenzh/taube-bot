import { code } from './highlight-code';
import { Marked, type Tokens } from 'marked';
import { escapeHtml } from './html-escape';
import { isSafeLink } from './link-policy';
import { safeRenderer, titleAttribute } from './markdown-renderer';

/** GitHub flavoured Markdown without raw HTML, remote images or links to other schemes. */
export function createMarkdownEngine(): Marked {
  return new Marked({
    gfm: true,
    renderer: {
      ...safeRenderer,
      code,
      link(
        this: { parser: { parseInline(tokens: Tokens.Generic[]): string } },
        token: Tokens.Link,
      ) {
        const label = this.parser.parseInline(token.tokens);
        if (!isSafeLink(token.href)) return label;
        return `<a href="${escapeHtml(token.href)}"${titleAttribute(token.title)}>${label}</a>`;
      },
    },
  });
}
