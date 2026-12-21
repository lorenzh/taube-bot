import createDOMPurify from 'dompurify';
import { SANITIZE_CONFIG } from './sanitize-config';

/** A link opens a new tab and gives that page no handle on this one. */
const LINK_TARGET = '_blank';
const LINK_REL = 'noopener noreferrer';

/**
 * DOMPurify for the page `win` belongs to, set up for agent answers: the tags and attributes of
 * `SANITIZE_CONFIG`, and every remaining link with `target` and `rel`. Returns a function from
 * untrusted HTML to a string that is safe to insert.
 */
export function createSanitizer(win: Window & typeof globalThis): (html: string) => string {
  const purify = createDOMPurify(win);
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', LINK_TARGET);
      node.setAttribute('rel', LINK_REL);
    }
  });
  return (html) => purify.sanitize(html, SANITIZE_CONFIG);
}
