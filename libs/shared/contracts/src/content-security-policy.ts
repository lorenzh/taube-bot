/**
 * Content Security Policy and Trusted Types of the web app (spec §10.4): agent output is
 * untrusted, so the page runs no inline script, loads nothing from another origin and takes
 * HTML into the DOM only through the policies named here.
 *
 * Three places carry the policy and a test keeps them equal: the `<meta>` of
 * `apps/web/src/index.html` (it also covers the dev server and a static file server), the header
 * of `serveWebApp` and the nginx example in `docs/host-setup.md`.
 */

/** Names of the Trusted Types policies the app creates; `trusted-types` lists exactly these. */
export const TRUSTED_TYPES_POLICY = {
  /** Sanitizes agent HTML right before it enters the page (`@taube-bot/shared/markdown`). */
  markdown: 'taube-bot-markdown',
  /** Angular's own policies: templates and the CLI bundler's lazy chunks. */
  angular: 'angular',
  angularBundler: 'angular#bundler',
  /** DOMPurify's policy for parsing the HTML it cleans. */
  dompurify: 'dompurify',
  /** Lets a plain string through where no policy fits: an icon, a same-origin worker script. */
  default: 'default',
} as const;

const SELF = "'self'";
const NONE = "'none'";

/**
 * The directives. `style-src` keeps `'unsafe-inline'`: Angular inserts the `<style>` elements of
 * its components at run time, and a static host cannot send a nonce per response
 * (https://angular.dev/best-practices/security). Scripts stay strict.
 */
const DIRECTIVES: Readonly<Record<string, readonly string[]>> = {
  'default-src': [NONE],
  'script-src': [SELF],
  'style-src': [SELF, "'unsafe-inline'"],
  'img-src': [SELF, 'data:'],
  'font-src': [SELF],
  'connect-src': [SELF],
  'worker-src': [SELF],
  'manifest-src': [SELF],
  'object-src': [NONE],
  'base-uri': [SELF],
  'form-action': [SELF],
  'require-trusted-types-for': ["'script'"],
  'trusted-types': Object.values(TRUSTED_TYPES_POLICY),
};

const serialize = (directives: Readonly<Record<string, readonly string[]>>) =>
  Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ');

/** The policy for a `<meta http-equiv="Content-Security-Policy">`, which cannot hold `frame-ancestors`. */
export const CONTENT_SECURITY_POLICY = serialize(DIRECTIVES);

/** The policy for an HTTP header: the same directives, and no page may frame the app. */
export const CONTENT_SECURITY_POLICY_HEADER = `${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'`;
