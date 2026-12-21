import { TRUSTED_TYPES_POLICY } from '@taube-bot/shared/contracts';
import { isIconSvg } from './icon-svg';
import { pageTrustedTypes, type TrustedTypesFactory } from './trusted-types';

export interface DefaultPolicyOptions {
  /** The origin of the page; a worker script must come from it. */
  readonly origin: string;
  readonly factory?: TrustedTypesFactory | undefined;
}

/**
 * The `default` Trusted Types policy: the browser asks it when code hands a plain string to a
 * sink, which `require-trusted-types-for 'script'` otherwise refuses. Two kinds of strings are
 * left that the app cannot wrap in a policy of its own, and only those pass:
 *
 * - the address of a worker script of this origin (the Angular builder rewrites
 *   `new Worker(new URL('…', import.meta.url))` only in that exact form);
 * - the HTML of an icon, which `ng-icon` puts into the DOM as an HTML string (`isIconSvg`).
 *
 * Everything else is refused with a `TypeError`, as without a default policy. Agent HTML never
 * relies on this policy; it goes through `createHtmlPolicy`.
 */
export function installDefaultPolicy({
  origin,
  factory = pageTrustedTypes(),
}: DefaultPolicyOptions): void {
  factory?.createPolicy(TRUSTED_TYPES_POLICY.default, {
    createHTML(input) {
      if (isIconSvg(input)) return input;
      throw new TypeError('Only an icon may be written as HTML without a policy.');
    },
    createScriptURL(input, _type, sink) {
      if (sink === 'ServiceWorkerContainer register' && input === '/ngsw-worker.js') return input;
      const url = new URL(input, origin);
      if (sink !== 'Worker constructor' || url.origin !== origin || url.protocol === 'blob:') {
        throw new TypeError('Only a worker from this origin may use a script URL string.');
      }
      return input;
    },
  });
}
