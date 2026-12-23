# Tech Stack

Versions are pinned in `package.json` and `bun.lock`; this page names the tools and why they were chosen. "Installed" means it is in the repository today. "Planned" tools are part of the design; add each one with its first use, not ahead of it.

## Workspace and runtime

| Tool       | Status    | Use                                                                                                                                                                                          |
| ---------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bun        | installed | Package manager, runtime of the server, test runner of the server, compiler of the server binary                                                                                             |
| Nx         | installed | Runs every task, caches results, enforces module boundaries through tags. Integrated setup with `tsconfig.base.json` paths, no TypeScript project references (Angular does not support them) |
| TypeScript | installed | Strict for app and server alike (see [Conventions](conventions.md))                                                                                                                          |

Bun is the only runtime. `bunfig.toml` sets `[run] bun = true`, so Nx, the Angular builder, Vitest and Playwright run on Bun even where Node.js is installed. Do not add Node-only steps.

## App (`apps/web`)

| Tool                              | Status    | Use                                                                                                                                                                                                  |
| --------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Angular                           | installed | Zoneless, standalone components, signals, OnPush, new control flow                                                                                                                                   |
| Angular HttpClient (`withFetch`)  | installed | API calls                                                                                                                                                                                            |
| Tailwind CSS v4                   | installed | Styles; `apps/web/.postcssrc.json` runs `@tailwindcss/postcss`, `apps/web/src/styles.css` holds the theme                                                                                            |
| Spartan ng (brain and helm)       | installed | UI components with the default Spartan theme (neutral), mobile first, dark mode by the `dark` class on `<html>`; helm code in `libs/shared/helm`, settings in `components.json`                      |
| ng-icons (Lucide)                 | installed | Icons of the Spartan helm components and the app                                                                                                                                                     |
| NgRx Signals                      | installed | One `signalStore` per domain, `withEntities` for lists, `rxMethod` for the WebSocket; first used by the auth stores in `libs/auth/web-data-access`                                                   |
| Transloco (`@jsverse/transloco`)  | installed | i18n at runtime with one build; German start and fallback language, English second; set up in `libs/shared/i18n`, lint against fixed texts with `@angular-eslint/template/i18n`                      |
| Angular Service Worker and SwPush | installed | Installable PWA, app shell cache, web push                                                                                                                                                           |
| date-fns, `@date-fns/tz`          | installed | Date and time formatting with the locale of the chosen language and IANA time zones                                                                                                                  |
| `Intl.NumberFormat`               | installed | Number formatting                                                                                                                                                                                    |
| web-push                          | installed | VAPID request signing and encrypted Web Push payloads                                                                                                                                                |
| DOMPurify                         | installed | Sanitizes the HTML of rendered Markdown before it enters the page, loaded lazily with the first answer (`libs/shared/markdown`); with the strict CSP and Trusted Types (`libs/shared/trusted-types`) |
| highlight.js                      | installed | Selected grammars for explicitly tagged code blocks in the Markdown worker                                                                                                                           |
| marked                            | installed | Markdown to HTML in the worker: GitHub flavoured, no raw HTML, no images, links only to `http`, `https` and `mailto`                                                                                 |
| xterm.js and FitAddon             | installed | Lazy terminal rendering and PTY resizing                                                                                                                                                             |
| noVNC                             | installed | Lazy desktop viewer over the authenticated WebSocket                                                                                                                                                 |
| Web Workers                       | installed | The Markdown worker (`libs/shared/markdown`); merging delta streams and big lists are still planned                                                                                                  |

## Server, launcher and `ta`

| Tool                      | Status    | Use                                                                                                           |
| ------------------------- | --------- | ------------------------------------------------------------------------------------------------------------- |
| Hono                      | installed | HTTP routes; typed client for the app through `hc`; WebSocket                                                 |
| `bun build --compile`     | installed | Single-file server and launcher binaries; `-c linux-arm64` builds for Linux on ARM64                          |
| Drizzle on `bun:sqlite`   | installed | Schema per domain, SQL migrations generated by `drizzle-kit generate` and checked in                          |
| Better Auth with passkeys | installed | Login with passkeys only (`better-auth`, `@better-auth/passkey`); `auth` CLI generates its Drizzle schema     |
| SimpleWebAuthn browser    | installed | `@simplewebauthn/browser` runs the passkey prompts of the app (the version Better Auth's passkey plugin uses) |
| Zod                       | installed | Schemas in the `contracts` libraries; validate every request, every `ta` call and every WebSocket event       |
| es-toolkit                | planned   | Small helpers instead of hand-written utilities                                                               |
| `@losoft/taube/contract`  | installed | Types of the Taube CLI streams (`libs/platform/taube`), in the same version as the CLI in the agent image     |
| TigerVNC and XFCE         | installed | On-demand display, window manager, desktop, panel, Thunar, Mousepad and XFCE Terminal                         |
| Rust and x11rb            | installed | Agent image build stage for the per-agent X11 computer tools                                                  |
| Google Chrome             | installed | Opt-in shared browser with private CDP transport and MCP tools                                                |
| Docker Engine API         | installed | The launcher calls API v1.44 over `/var/run/docker.sock` with Bun's `fetch`; exec hijacks a raw socket        |
| Docker, built on the host | installed | Images for server, launcher and agent; the agent image is never pulled from a registry                        |

## Quality

| Tool                 | Status    | Use                                                                                       |
| -------------------- | --------- | ----------------------------------------------------------------------------------------- |
| ESLint (flat config) | installed | typescript-eslint, angular-eslint, `@nx/enforce-module-boundaries`, eslint-plugin-sonarjs |
| Prettier             | installed | Formatting of TypeScript, templates, JSON and Markdown; `nx format`                       |
| Vitest               | installed | App unit and component tests through `@angular/build:unit-test`, with jsdom               |
| `bun:test`           | installed | Server, TypeScript library and workspace rule tests                                       |
| Playwright           | installed | E2E on desktop Chrome and a Pixel 7 viewport                                              |
| GitHub Actions       | installed | CI on push to `main` and on pull requests                                                 |

ESLint, not Biome: Biome does not check Angular templates.

## Decided against

| Option                        | Reason                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------ |
| Node.js                       | Bun runs every tool; one runtime is simpler                                    |
| tRPC                          | Hono's `hc` client gives typed calls without a second framework                |
| A Docker socket proxy         | A launcher with a fixed template is narrower than a filtered Docker API        |
| Docker CLI or dockerode       | Bun's `fetch` speaks HTTP over a unix socket; the launcher needs a dozen calls |
| A secret-injecting HTTP proxy | `vault run` hands values to one process; no proxy in the request path          |
| MCP as the agent tool         | The `ta` CLI works the same in every backend and is easy to audit              |
| OpenTelemetry                 | Structured JSON logs are enough for one user                                   |
| Firefox and Safari tests      | The app is used on Chrome only                                                 |
