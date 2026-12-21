# Agent Instructions

Taube Bot is a self-hosted AI assistant for one user. It runs on a Linux host with Docker and drives coding agents through the Taube CLI. The UI is an Angular PWA used on Chrome (desktop and Android, Pixel 7); the API is Hono on Bun.

## Package Manager

- Use **Bun** (version in `package.json` `packageManager`): `bun install --frozen-lockfile`
- Nx runs every task. Call it as `bun nx …`.
- Bun is the only runtime. `bunfig.toml` (`[run] bun = true`) runs Nx, the Angular builder, Vitest and Playwright on Bun even where Node is installed; do not add Node-only steps or `node` calls.

## Commands

| Task                                                                             | Command                                           |
| -------------------------------------------------------------------------------- | ------------------------------------------------- |
| App and server in dev mode (app on :4200, `/api` proxied to the server on :8080) | `bun run dev`                                     |
| All unit tests                                                                   | `bun run test`                                    |
| Server unit tests                                                                | `bun nx test server` (or `bun test` in the root)  |
| App unit tests (Vitest)                                                          | `bun nx test web`                                 |
| Integration tests: chat and reconcile against the real Taube CLI (Linux)         | `bun run integration`                             |
| E2E tests (Playwright, Chrome only)                                              | `bun run e2e`                                     |
| Lint, typecheck and format check                                                 | `bun run check`                                   |
| Migration after a schema change (never edit a checked-in one)                    | `bun run db:generate`                             |
| Better Auth schema after a change of its options, then `db:generate`             | `bun run auth:generate`                           |
| Format                                                                           | `bun run format`                                  |
| Build app and server binary                                                      | `bun run build`                                   |
| Server binary for Linux on ARM64                                                 | `bun nx build server -c linux-arm64`              |
| `ta` binary for Linux on ARM64 or x64                                            | `bun nx build ta -c linux-arm64` / `-c linux-x64` |
| Launcher binary for Linux on ARM64                                               | `bun nx build launcher -c linux-arm64`            |

Run `bun run check`, `bun run test`, `bun run integration` and `bun run e2e` before proposing a change.

E2E starts the server and the app itself. On a machine with a preinstalled Chromium that does not match Playwright's build, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to that browser.

## External References

| Need                                                                                | File                               |
| ----------------------------------------------------------------------------------- | ---------------------------------- |
| Development guide, commands, CI                                                     | `docs/development/README.md`       |
| Services, rights, container lifecycle, repo map, dependency rules                   | `docs/development/architecture.md` |
| Tools and libraries, installed and planned                                          | `docs/development/tech-stack.md`   |
| Code, Angular, server, UI, time and format rules                                    | `docs/development/conventions.md`  |
| Test levels, which tests to write, E2E                                              | `docs/development/testing.md`      |
| Robustness checklist (limits, abort, races, failures, fakes, secrets, docs, README) | `docs/development/robustness.md`   |
| Contributing, PR rules                                                              | `CONTRIBUTING.md`                  |
| Security policy                                                                     | `SECURITY.md`                      |

## Structure

| Path                             | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                       | Angular PWA (zoneless, standalone, OnPush), unit tests with Vitest                                                                                                                                                                                                                                                                                                                                                                                                           |
| `apps/web-e2e`                   | Playwright E2E against server and app; projects `desktop-chrome` and `android-chrome` (Pixel 7)                                                                                                                                                                                                                                                                                                                                                                              |
| `apps/server`                    | Hono on Bun; `src/app.ts` builds the app API, `src/agent-app.ts` the agent API (port 8081), `src/main.ts` serves both; tests with `bun:test`                                                                                                                                                                                                                                                                                                                                 |
| `apps/ta`                        | The agents' CLI `ta` (Bun binary); commands and output only, the shared contract lives in `libs/agent-api/contracts`; tests use a fake server and the real routes                                                                                                                                                                                                                                                                                                            |
| `apps/launcher`                  | Launcher start (port 9000, shared secret, Docker socket); the logic lives in `libs/launcher/*`; tests use a fake Docker Engine API, no daemon                                                                                                                                                                                                                                                                                                                                |
| `libs/<domain>/<type>`           | One folder per domain with only the types it needs: `contracts`, `server-api`, `server-domain`, `server-data`, `web-data-access`, `web-feature`, `web-ui`, `util`                                                                                                                                                                                                                                                                                                            |
| `libs/shared/…`                  | Domain-free code: `contracts` (IDs, `Result`, error catalog, `parseInput`), `util` (`assertNever`, format functions), `ui` (`SelectRow`), `helm` (Spartan), `i18n` (Transloco, translations)                                                                                                                                                                                                                                                                                 |
| `libs/platform/…`                | `server-kit` (config from the environment, JSON-line logger, injectable `Clock`, subnet guard, origin check, client address, rate limit), `db` (Drizzle on `bun:sqlite`, migration runner), `launcher-contracts` (launcher API schemas), `launcher-client` (the server's typed launcher client), `taube` (Taube CLI calls through it), `taube-testing` (the real Taube CLI as local processes for integration tests), `realtime/{contracts,server,web}` (WebSocket at `/ws`) |
| `libs/agent-api/…`               | Agent API for `ta` on port 8081: `contracts` (routes, limits, errors), `server-domain` (token check, notify limit, vault calls, Taube-only commands), `server-api` (`/agent/v1`)                                                                                                                                                                                                                                                                                             |
| `libs/auth/…`                    | Passkey login with Better Auth: `contracts`, `server-data` (generated Better Auth schema, security log, setup token), `server-domain`, `server-api` (`/api/auth/*`, `requireSession`)                                                                                                                                                                                                                                                                                        |
| `tools/workspace-rules`          | Tag scheme and import rules for ESLint, the domain-public-api rule, the architecture test                                                                                                                                                                                                                                                                                                                                                                                    |
| `tools/deploy-checks`            | Static checks of `docker-compose.yml` and the Dockerfiles (rights, networks, pinned images)                                                                                                                                                                                                                                                                                                                                                                                  |
| `images/{server,launcher,agent}` | Dockerfiles; `docker-compose.yml` runs server and launcher and builds the agent image; host setup in `docs/host-setup.md`                                                                                                                                                                                                                                                                                                                                                    |

Every project has three tags: `scope:` (domain, `shared`, `platform`, or the app's scope), `type:` (library type, `app`, `e2e`, `tool`) and `platform:` (`web`, `server`, `shared`). `@nx/enforce-module-boundaries` builds its rules from `tools/workspace-rules/src/tag-scheme.mjs`: web and server never import each other, a domain imports another only through its `contracts` or `server-domain` and only along the table in `docs/development/architecture.md`. Add a library as `docs/development/conventions.md` ("Add a library") says: tags, path alias `@taube-bot/<path below libs>`, and a README; a new domain also gets a row in the repository map; `bun nx test workspace-rules` fails otherwise.

## Key Conventions

- TypeScript is strict for app and server alike (`tsconfig.base.json`), including `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. No `any`.
- ESLint rules are shared by app and server (`eslint.config.mjs`): cognitive complexity 15, cyclomatic complexity 10, `max-depth` 3, `max-params` 4, 40 lines per function, 300 lines per file. Templates: cyclomatic complexity 5, conditional complexity 3; move complex conditions into `computed()`. Never loosen a limit to make code pass; split the code.
- Small functions with one task. Constants instead of magic values. Keep logic out of components: smart components in `web-feature`, dumb components in `web-ui`.
- Angular: signals, `input()`/`output()`, `inject()`, new control flow, `ChangeDetectionStrategy.OnPush`. State in NgRx Signal Stores (`signalStore`, `withEntities`).
- Texts: no fixed text in templates; use Transloco keys (`{{ 'key' | transloco }}`) from `libs/shared/i18n`, German and English. The server sends error codes; the app translates them under `errors.<code>`. See `docs/development/conventions.md` ("Texts and languages").
- Server: routes stay thin (validate, call, answer); logic lives in domain code without HTTP or SQL.
- Times are UTC in the API and DB; format dates and numbers only through the format functions of `@taube-bot/shared/util` (`formatDate`, `formatTime`, `formatDateTime`, `formatNumber`, `formatRelative`); lint forbids direct calls elsewhere.
- UI: a choice from fixed values is a row with the current value and an arrow (e.g. `System ›`) that opens a bottom sheet. No dropdowns, no segmented controls. Checkboxes or switches only for on/off.
- Implementation and reviews: work through `docs/development/robustness.md`. For each point that applies, write a test; for each that does not, say why in the PR. Reviewers probe every point.
- Tests: write the test first. Test only scenarios that can happen; no tests for impossible inputs and no defensive code for them. Coverage is reported, never a gate.
- Chrome only: E2E runs desktop Chrome and a Pixel 7 viewport. No Firefox or Safari projects.
- Use synthetic data in tests, fixtures and screenshots.

## Docs

- A new domain, app or tool gets one row in the repository map of `docs/development/architecture.md`, and every new dependency between domains one in its dependency table, in the same change; a new library inside a listed group needs no edit there.
- A new library ships with its `README.md` (headings Purpose, Public API, Tests; template in `docs/development/lib-readme-template.md`), and a change to its public API updates it. `bun nx test workspace-rules` fails without it.
- Keep `docs/` in step with the code: when a planned part becomes real, remove its `(planned)` mark or change its map row there.

## Not Set Up Yet

PWA service worker and es-toolkit are part of the design but not installed. Add each one with its first use, not ahead of it.

## Git

- PR title: `type(scope)!: description` (`feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`); `!` only for breaking changes.
