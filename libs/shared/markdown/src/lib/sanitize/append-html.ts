import type { TrustedHtml } from '@taube-bot/shared/trusted-types';

/**
 * Adds HTML at the end of `host`. This is the only place of the app that writes HTML into the
 * DOM, and it takes only what `HtmlPolicy.createHTML` made (a test of the workspace fails on
 * `innerHTML` and its siblings anywhere else).
 */
export function appendHtml(host: Element, html: TrustedHtml): void {
  // A TrustedHTML is no string for TypeScript, though the DOM takes it here.
  host.insertAdjacentHTML('beforeend', html as string);
}
