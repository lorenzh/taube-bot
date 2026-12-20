# Conventions

These rules apply to the app, the server and every library. `bun run check` enforces most of them; reviews check the rest. Never loosen a limit to make code pass: split the code.

## TypeScript

- One `tsconfig.base.json` for app and server: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals`, `noUnusedParameters`.
- No `any`. Derive types from Zod schemas once Zod is installed.
- Branded IDs (`AgentId`, `TaubeSessionId`, `RequestId`, `VaultEntryId`) so IDs cannot be mixed up.
- Exhaustive `switch` with a `never` check instead of branches for cases that cannot happen.
- Errors are typed results with codes from a catalog per domain in its `contracts` library, not thrown strings. The server sends codes; the app translates them.

## Code size

| Rule                                    | Limit |
| --------------------------------------- | ----- |
| `sonarjs/cognitive-complexity`          | 15    |
| `complexity` (cyclomatic)               | 10    |
| `max-depth`                             | 3     |
| `max-params` (use an object for more)   | 4     |
| `max-lines-per-function` (not in specs) | 40    |
| `max-lines` per file                    | 300   |
| Template cyclomatic complexity          | 5     |
| Template conditional complexity         | 3     |

- Small functions with one task. Keep logic apart from output.
- Constants instead of magic values.
- Helpers go into `util` libraries or helper files next to the code that uses them.
- Comments only for what the code cannot say: a reason, a constraint, a link to the design.

## Structure

- New code goes into a library under `libs/<domain>/…` or `libs/shared/…`, not into an app. Apps only wire routes, layout and startup.
- Each library has one task and one tag pair: `scope:<domain>` and `type:<kind>`. See the dependency rules in [Architecture](architecture.md#dependency-rules).
- Name every new library in the repository map of [Architecture](architecture.md#repository-map) in the same change.

## Angular

- Standalone components, zoneless, `ChangeDetectionStrategy.OnPush`.
- `input()`, `output()`, `model()`, `inject()` and the new control flow (`@if`, `@for`).
- Smart components in `web-feature` connect store and router. Dumb components in `web-ui` get inputs and emit outputs, with no store and no service.
- Components read state from stores only, never straight from the API.
- Move complex template conditions into `computed()`.
- No fixed text in templates once Transloco is installed.

## Server

- Routes stay thin: validate, call the domain, answer.
- Domain logic has no HTTP and no SQL. Data access lives in `server-data`.
- Logs are structured JSON lines. Never log environment variables, tokens, stdin or secret values.
- A checked-in migration is never changed; add a new one.

## UI

- Mobile first; Chrome on Android (Pixel 7) and desktop.
- A choice from fixed values is a row or field with the current value and an arrow, for example `System ›`, even for two or three values. Tapping it opens a bottom sheet with the list, a checkmark at the current value and a short explanation per option. The choice applies at once and closes the sheet. Long lists such as time zones have a search field at the top.
- No dropdowns and no segmented controls.
- Checkboxes or switches only for on and off.
- Tabs only to switch between areas of a page, such as the two areas of settings.

## Settings

- **This device:** what only changes how this device shows or notifies (design, language, display time zone, date, time and number formats, chat options, push on this device). Stored in `localStorage` under a versioned key and checked with a Zod schema; an invalid value falls back to the defaults.
- **Server:** everything that affects agents, containers, logins, security or other devices. Stored in the database, read-only while offline; a change is sent to all open devices as `settings.changed`.

## Time and numbers

- Times are UTC (ISO 8601) in the API and in the database. Format them only when you show them.
- The server time zone applies to routines, to `TZ` in agent containers and to the system rules for agents. Routine times are always in the server time zone.
- The display time zone, date, time and number formats are device settings.
- Format dates, times and numbers only through the format functions in `libs/shared/util` (`formatDate`, `formatTime`, `formatDateTime`, `formatNumber`), once they exist. Lint forbids direct calls elsewhere.

## Security

- Agent output is untrusted: sanitize Markdown, use a strict CSP and Trusted Types.
- Cookies are `Secure`, `HttpOnly` and `SameSite=Strict`. API and WebSocket check the origin.
- The service worker caches only the app shell, never `/api` or `/ws`.

## Data in the repository

- Use synthetic data in tests, fixtures, examples and screenshots. Never real chats, tokens, logs or personal data.

## Git

- Conventional Commits; the pull request title becomes the squash subject: `type(scope)!: description` with `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci` or `chore`.
- `!` only for breaking changes.
