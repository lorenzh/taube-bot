# @taube-bot/shared/trusted-types

## Purpose

The Trusted Types policies of the web app (spec §10.4). `require-trusted-types-for 'script'` makes the browser refuse every string that reaches an HTML or script sink; this library makes the two ways through: a policy that sanitizes, and a narrow `default` policy.

## Public API

- `createHtmlPolicy(name, sanitize)`: a policy whose `createHTML` runs `sanitize`; the page inserts untrusted HTML only through it. Without Trusted Types it returns the sanitized string.
- `installDefaultPolicy({ origin })`: the `default` policy, installed once before the app starts. It accepts same-origin network URLs only at the Worker constructor and the HTML of an icon (`isIconSvg`, what `ng-icon` writes with `innerHTML`); every other string is refused.
- `isIconSvg(markup)`: one `<svg>` of drawing shapes with a fixed set of geometry and color attributes. Only the Lucide stroke-width declaration may supply inline CSS.

The policy names are `TRUSTED_TYPES_POLICY` in `@taube-bot/shared/contracts`, next to the Content Security Policy that lists them.

Only the literal path /ngsw-worker.js is accepted at service worker registration.

## Tests

`bun nx test shared-trusted-types`: specs for the icon check, the default policy and the HTML policy. Whether the browser enforces them runs in the Playwright suite (`apps/web-e2e/src/markdown.spec.ts`).
