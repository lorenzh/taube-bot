import { TRUSTED_TYPES_POLICY } from '@taube-bot/shared/contracts';
import { createHtmlPolicy, type HtmlPolicy } from '@taube-bot/shared/trusted-types';

let policy: Promise<HtmlPolicy> | undefined;

/**
 * The policy for agent HTML, made on first use. DOMPurify loads with it as a chunk of its own,
 * so the first screen does not carry it. A browser allows a policy name once; the promise is
 * kept, so a second call gets the same policy.
 */
export function loadHtmlPolicy(): Promise<HtmlPolicy> {
  policy ??= import('../sanitize/create-sanitizer').then(({ createSanitizer }) =>
    createHtmlPolicy(TRUSTED_TYPES_POLICY.markdown, createSanitizer(window)),
  );
  return policy;
}
