# @taube-bot/shared/markdown

## Purpose

Shows untrusted agent text as Markdown (spec §10.4). A Web Worker renders it with `marked` (no raw HTML, no images, links only to `http`, `https` and `mailto`), DOMPurify cleans every piece on the main thread, and the result enters the page only through the Trusted Types policy `taube-bot-markdown`. DOMPurify loads lazily with the first answer.

## Public API

- `MarkdownView` (`<ta-markdown [text]>`): the plain text first, the rendered Markdown once ready; a text over `MARKDOWN_MAX_CHARS` (256 KiB), a failed render or a render over 10 s stays plain text. Links open in a new tab with `rel="noopener noreferrer"`. The worker highlights tagged Bash, JavaScript, JSON, Python and TypeScript blocks with highlight.js. Unknown languages, blocks over 8,192 characters and highlighted output over 32,768 characters use escaped text. DOMPurify preserves six token classes only on spans inside code.
- `MARKDOWN_WORKER_FACTORY`, `WorkerPort`: the worker behind an injection token, so a test renders in the same thread.

The messages between page and worker (`MarkdownRequest`, `MarkdownResponse`, the limits) and the policy names are in `@taube-bot/shared/contracts`.

## Tests

`bun nx test shared-markdown`: Vitest specs for the renderer, the sanitizer, the policy, the worker queue and the component. The real worker and the Content Security Policy run in the Playwright suite (`apps/web-e2e/src/markdown.spec.ts`). `tools/workspace-rules` fails on `innerHTML` and its siblings outside `append-html.ts`.
