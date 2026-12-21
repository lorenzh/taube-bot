import type { Config } from 'dompurify';

/** What a rendered answer may contain: the tags Markdown produces and nothing else. */
const ALLOWED_TAGS = [
  'a',
  'p',
  'br',
  'hr',
  'strong',
  'em',
  'del',
  'code',
  'span',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
];

/** `start` numbers a list, `align` a table column; the sanitizer limits classes to code tokens. */
const ALLOWED_ATTR = ['href', 'title', 'start', 'align', 'class'];

/** Only these schemes survive in `href`, whatever the tag. */
const ALLOWED_URI = /^(?:https?:|mailto:)/i;

export const SANITIZE_CONFIG: Config = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  // DOMPurify checks the value of an attribute it does not know as URI-safe against the pattern below.
  ADD_URI_SAFE_ATTR: ['start', 'align'],
  ALLOWED_URI_REGEXP: ALLOWED_URI,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOW_UNKNOWN_PROTOCOLS: false,
};
