import { pageTrustedTypes, type TrustedTypesFactory } from './trusted-types';

/** What the page needs of a Trusted Types policy; the DOM types of TypeScript have none. */
export interface HtmlPolicy {
  createHTML(untrusted: string): TrustedHtml;
}

/** A `TrustedHTML` of the browser, or a plain string where the browser has no Trusted Types. */
export type TrustedHtml = string | object;

/**
 * The one door for untrusted HTML: a Trusted Types policy whose `createHTML` sanitizes. With
 * `require-trusted-types-for 'script'` the browser refuses any other HTML at the DOM sinks,
 * so what enters the page has passed `sanitize`. Without Trusted Types (jsdom, old browsers)
 * the policy returns the sanitized string, which those sinks accept.
 */
export function createHtmlPolicy(
  name: string,
  sanitize: (html: string) => string,
  factory: TrustedTypesFactory | undefined = pageTrustedTypes(),
): HtmlPolicy {
  if (factory === undefined) return { createHTML: sanitize };
  return factory.createPolicy(name, { createHTML: sanitize }) as HtmlPolicy;
}
