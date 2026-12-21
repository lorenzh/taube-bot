/** Schemes a link of an agent answer may use; `javascript:`, `data:` and the rest are dropped. */
const ALLOWED_LINK = /^(?:https?:|mailto:)/i;

/**
 * Whether a link destination may become a link. A relative path or an anchor stays plain text:
 * the agent's files do not exist on the web. Control characters and spaces before the scheme
 * would let `java\tscript:` through some parsers, so only a value that starts with the scheme counts.
 */
export function isSafeLink(href: string): boolean {
  return ALLOWED_LINK.test(href);
}
