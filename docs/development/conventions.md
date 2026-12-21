# Conventions

These rules apply to the app, the server and every library. `bun run check` enforces most of them; reviews check the rest. Never loosen a limit to make code pass: split the code.

## TypeScript

- One `tsconfig.base.json` for app and server: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals`, `noUnusedParameters`.
- No `any`. Derive types from Zod schemas.
- Import zod as a namespace: `import * as z from 'zod'` (`import type * as z` for types only), never `import { z } from 'zod'`. The named `z` defeats tree-shaking of zod in the app build (initial bundle 852 kB instead of 508 kB). `no-restricted-syntax` forbids it in every project (`tools/workspace-rules/src/format-restrictions.mjs`).
- Branded IDs (`AgentId`, `TaubeSessionId`, `RequestId`, `VaultEntryId` in `@taube-bot/shared/contracts`) so IDs cannot be mixed up.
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

## Robustness

- Before you propose a change, and when you review one, work through the [robustness checklist](robustness.md). Write a test for each point that applies and state why in the PR for each that does not; reviewers probe every point.

## Structure

- New code goes into a library under `libs/<domain>/…`, `libs/platform/…` or `libs/shared/…`, not into an app. Apps only wire routes, layout and startup.
- Each library has one task. The import rules are in [Architecture](architecture.md#dependency-rules); `bun run check` enforces them.

### Tags

Every Nx project has exactly three tags, one per dimension. `tools/workspace-rules/src/tag-scheme.mjs` defines them; ESLint builds its import rules from that file and the architecture test checks every `project.json` against it.

| Dimension   | Values                                                                                                                                             | Meaning                                                              |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `scope:`    | a domain (`auth`, `agents`, `chat`, …), `shared`, `platform`; for apps, E2E and tools `web`, `server`, `ta`, `tools` (`apps/launcher`: `launcher`) | Who owns the code; decides which domains it may import               |
| `type:`     | `contracts`, `server-api`, `server-domain`, `server-data`, `web-data-access`, `web-feature`, `web-ui`, `util`, `platform`; `app`, `e2e`, `tool`    | What the code is; decides which kinds of library it may import       |
| `platform:` | `web`, `server`, `shared`                                                                                                                          | Where the code runs: browser, Bun, or both; web and server never mix |

- A domain library lives in `libs/<domain>/<type>` and its folder name is its type. `contracts` is always `platform:shared`, `server-*` always `platform:server`, `web-*` always `platform:web`; `util` and `platform` libraries pick the side they run on.
- `libs/shared/<name>` has `scope:shared` and the type that fits (`contracts`, `util`, `web-ui`). `libs/platform/<name>` has `scope:platform` and `type:platform`.
- The path alias is `@taube-bot/` plus the path below `libs/`, for example `@taube-bot/chat/contracts` for `libs/chat/contracts`. The rule `taube-bot/domain-public-api` reads domain and type from it.

### Add a library

1. Copy `libs/shared/contracts` (a TypeScript library without Angular) to `libs/<domain>/<type>`. For an Angular library run `bun nx g @nx/angular:library --directory=libs/<domain>/<type> --name=<domain>-<type> --importPath=@taube-bot/<domain>/<type> --tags=scope:<domain>,type:<type>,platform:web --unitTestRunner=none` (preview with `--dry-run`), remove the sample component and copy `tsconfig*.json`, `eslint.config.mjs` and the `typecheck` and `test` targets from `libs/shared/ui`. Its `test` target runs Vitest through `@angular/build:unit-test` with `buildTarget: web:build:development` and the library's `tsconfig.spec.json`, so the library needs no build of its own (the generator's `vitest-angular` option needs a buildable library).
2. In `project.json` set `name` to `<domain>-<type>` (`shared-<name>`, `platform-<name>`), fix `sourceRoot` and the paths in the targets, and set the three tags. Every library has the targets `lint` (inferred), `typecheck` and `test`. TypeScript libraries test with `bun test`; Angular libraries with Vitest like `apps/web`.
3. `tsconfig.lib.json` type-checks the library code with neither DOM nor Bun types, so code for `platform:shared` cannot use either; `tsconfig.json` adds Bun types for the tests and lets Bun resolve the path aliases. A `platform:web` library adds `"dom"` to `lib`; a `platform:server` library may use Bun types in `tsconfig.lib.json` as well (`libs/platform/server-kit` does, for `setTimeout`).
4. Add the path alias to `tsconfig.base.json`: `"@taube-bot/<domain>/<type>": ["./libs/<domain>/<type>/src/index.ts"]`. Export the public API from `src/index.ts` only.
5. The repository map in [Architecture](architecture.md#repository-map) has one row per domain or group (`libs/runtime/*`), so a library inside a listed group needs no edit there. A new domain adds one row; a new dependency between domains also needs a row in its dependency table and in `DOMAIN_DEPENDENCIES` of `tag-scheme.mjs`.
6. Add a `README.md` to the library folder with the headings Purpose, Public API and Tests, as [the template](lib-readme-template.md) shows. A new lib ships with its README; `bun nx test workspace-rules` fails for a lib without one.
7. Run `bun run check` and `bun run test`; `bun nx test workspace-rules` names any project that breaks the scheme, matches no row of the map or lacks its README.

### Results and errors

- Shared types and helpers live in `@taube-bot/shared/contracts`: branded IDs (`brandedId`, `AgentId`, …), `Result` with `ok()` and `err()`, `parseInput()` for input from outside, and the `ErrorCatalog` type.
- A domain's error codes are an `as const` object in its `contracts` library, in an `error-codes.constants.ts` file: `export const CHAT_ERROR = { notFound: 'chat.not-found' } as const satisfies ErrorCatalog<'chat'>;`. Every code starts with the domain name. Functions return `Result<Value, ErrorCode<typeof CHAT_ERROR>>`.

## Angular

- Standalone components, zoneless, `ChangeDetectionStrategy.OnPush`.
- `input()`, `output()`, `model()`, `inject()` and the new control flow (`@if`, `@for`).
- Smart components in `web-feature` connect store and router. Dumb components in `web-ui` get inputs and emit outputs, with no store and no service.
- Components read state from stores only, never straight from the API.
- Move complex template conditions into `computed()`.
- No fixed text in templates: every text comes from a translation key (see [Texts and languages](#texts-and-languages)).

## Texts and languages

- Transloco (`@jsverse/transloco`) translates the app: one build, the language switches at runtime, German is the start and fallback language, English the second. `provideI18n()` of `@taube-bot/shared/i18n` sets it up; `LanguageStore` of `@taube-bot/settings/web-data-access` applies the language of this device (a device setting, `language` of `FormatPreferences`) and keeps `<html lang>` in step. The script `apps/web/public/theme-init.js` sets `<html lang>` before Angular starts.
- No fixed text in templates. Write `{{ 'settings.heading' | transloco }}`, `[attr.aria-label]="'app.settings' | transloco"`, `[label]="'settings.theme.label' | transloco"` or, with parameters, `{{ 'chat.composer.label' | transloco: { name: name() } }}`. Symbols without letters (`›`, `✓`) may stay. In code, use `translateSignal` of Transloco or `translateOptions` of `@taube-bot/shared/i18n`, so the text follows a switch of the language.
- Lint: angular-eslint's `@angular-eslint/template/i18n` rule finds text nodes, fixed words around an interpolation and attributes with letters, in template files and inline templates (tests included; bind a fixture text through a property). `tools/workspace-rules/src/template-text.mjs` configures it, with the attributes that name code (`variant`, `size`, `data-testid`, …); every Angular project's `eslint.config.mjs` adds `noFixedTextConfigs`, except the generated Spartan helm. Never add Angular `i18n` attributes, which `eslint --fix` would suggest: the app has no `$localize`, so they fail at runtime. That rule does not see string literals, so the workspace rule `taube-bot-template/no-literal-text` (`tools/workspace-rules/src/no-literal-text.mjs`, part of the same config) flags string literals with letters in bindings and interpolations (`[label]="'Design'"`, `{{ ok() ? 'Ja' : 'Nein' }}`, `title="{{ 'Hallo' }}"`) and the static `value` of inputs and buttons. A literal piped to `transloco` or passed to `t(…)` or `translate(…)` is fine, also as a branch of a condition (`(open() ? 'menu.close' : 'menu.open') | transloco`) and as a value of their parameter object. So is code: a literal in an event handler, in a comparison, an `in` or `.includes(…)` check, or bound to an attribute that names code (`routerLink`, `class`, `ngClass`, `class.*`, `style.*`, `type`, `name`, `role`, `attr.role`, ARIA states such as `attr.aria-pressed`). Template literals (`` `a ${b}` ``) are not checked; reviews catch them. A test in `tools/workspace-rules` checks that every `platform:web` project except the helm applies both rules.
- Where texts live: the root translations are `libs/shared/i18n/src/lib/translations/de.ts` and `en.ts`, TypeScript objects bundled with the app, so the first render has its texts and they work offline. `en.ts` is typed with `Messages<typeof de>`, so a key missing in one language fails the type check. Keys are grouped by the part of the app: `app` (shell), `selectRow` (shared UI), `errors`. The settings page has its own lazy scope `settings` (`provideSettingsTexts()` in `@taube-bot/settings/web-feature`); the scope `auth` works the same way. Inside a scope the pipe takes the full key (`settings.heading`), while `translateSignal` and `translateOptions` take it relative to the scope (`theme`, not `settings.theme`).
- A domain owns its texts: once it has a `web-feature`, its texts go into `libs/<domain>/web-feature/src/i18n/de.ts` and `en.ts`, registered as a Transloco scope named after the domain in its routes, and its keys start with the domain (`chat.send`).

  ```ts
  providers: [
    provideTranslocoScope({
      scope: 'chat',
      loader: {
        de: () => import('./i18n/de').then((texts) => texts.de),
        en: () => import('./i18n/en').then((texts) => texts.en),
      },
    }),
  ];
  ```

- Error codes: the server sends the code of a domain's error catalog; the app shows `{{ code | errorMessage }}` (or `translateError(transloco, code)` in code). The key is `errors.<code>`, e.g. `errors.db.migration-failed`. Error texts stay in the root translations even for domains, because an error can show anywhere and must not wait for a scope. When a catalog the app can see gets a code, add its text in both languages; `tools/workspace-rules/src/app-texts.spec.ts` fails otherwise. A new catalog goes into that test as visible or, with its reason, as hidden (startup only, or internal like the launcher API). A code without a text, e.g. from a newer server, shows `errors.unknown` with the raw code: "Unbekannter Fehler (chat.not-found)".

## Server

- Routes stay thin: validate, call the domain, answer.
- Domain logic has no HTTP and no SQL. Data access lives in `server-data`.
- Logs are structured JSON lines, written with `createLogger` from `@taube-bot/platform/server-kit`. Never log environment variables, tokens, stdin or secret values.
- Read the environment once at start with `loadConfig`; pass the typed config on, never `process.env`.
- Code that depends on time takes a `Clock` (`systemClock` in production, `createManualClock` in tests) instead of calling `Date` or `setTimeout`.
- A domain's tables live in `libs/<domain>/server-data/src/**/*.schema.ts`; `drizzle.config.ts` collects only files with that name. Run `bun run db:generate` after a change.
- A checked-in migration is never changed; add a new one.
- No foreign keys between domains: a table refers to a row of another domain only by its branded ID column (for example `agentId` typed as `AgentId`), because a `server-data` library may not import another domain's `server-data`. The domain logic keeps such references valid. Foreign keys inside one domain are fine.

## UI

- Mobile first; Chrome on Android (Pixel 7) and desktop.
- A choice from fixed values is a row or field with the current value and an arrow, for example `System ›`, even for two or three values. Tapping it opens a bottom sheet with the list, a checkmark at the current value and a short explanation per option. The choice applies at once and closes the sheet. Long lists such as time zones have a search field at the top.
  Use `SelectRow` from `@taube-bot/shared/ui` for it; do not build another one:

  ```html
  <ta-select-row
    [label]="'settings.theme.label' | transloco"
    [options]="themeOptions()"
    [(value)]="theme"
  />
  ```

  `options` is a list of `SelectOption` (`value`, `label`, `description`); `value` is a `model()`, so bind it two-way or use `[value]` with `(valueChange)`. Lists with more than 12 options get the search field by themselves (`MAX_OPTIONS_WITHOUT_SEARCH`). Build translated options with `translateOptions(prefix, values)` of `@taube-bot/shared/i18n`; it reads `<prefix>.<value>.label` and `<prefix>.<value>.description` and follows a switch of the language.

- Components use Spartan ng with Tailwind classes. Add a Spartan helm component with `bun nx g @spartan-ng/cli:ui <name>`; `components.json` puts it into `libs/shared/helm` as an entry point `@taube-bot/shared/helm/<name>`. Keep generated helm code as Spartan writes it, apart from formatting. The Nx project keeps the name `ui-helm`, because the Spartan CLI finds the library by it.
- Colours come from the theme variables in `apps/web/src/styles.css` (`bg-background`, `text-muted-foreground`, …), so dark mode works without `dark:` classes in most places.
- Dark mode: the class `dark` on `<html>`. The design of this device (`system`, `light`, `dark`) is stored in `localStorage` under `taube-bot.device.v1` as one object (`theme`, `language`, the display zone and formats, `toolCallsCollapsed`, `enterSends`; a field that does not validate falls back to its default alone). The version is part of the key: a change of the shape that old data cannot satisfy gets the key `…v2`; the old key stays unread and the device starts from the defaults, there is no migration of `v1`; the script `apps/web/public/theme-init.js` (an external file, because the Content Security Policy allows no inline script) applies the design and `<html lang>` before Angular starts, and `ThemeStore` and `LanguageStore` in `@taube-bot/settings/web-data-access` keep them in step afterwards. Both write through `DeviceSettingsStore`, which merges a change into what is stored at that moment, so one setting never drops another, not even one changed in another tab. `LanguageStore` applies a language before it stores it, so texts and `<html lang>` stay in step even when storing fails. The script lists the languages itself; a test in `tools/workspace-rules` checks the list against `LANGUAGES`. The production build does not inline critical CSS (`inlineCritical: false` in `apps/web/project.json`), because the inlined part would hold only the light theme at first paint.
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
- Format dates, times and numbers only through the format functions of `@taube-bot/shared/util`: `formatDate`, `formatTime`, `formatDateTime`, `formatNumber` and `formatRelative` ("vor 5 Min.", for chat and sub-agent lists). Each takes a UTC ISO string or a `Date` and a `FormatSettings` object.
- `FormatSettings` (Zod schema in `@taube-bot/shared/contracts`) is the device's `FormatPreferences` (language, display time zone `server`, `device` or an IANA zone, date, time and number format, each `locale` by default) plus the server time zone, which `server` resolves to. The server formats push texts with the preferences of the subscription; it cannot resolve `device`, so a push subscription stores the device's IANA zone (from `resolveDisplayZone`) instead.
- `getSystemTimeZone()` names the zone of the runtime (the device in the app, the host on the server, e.g. the default server zone on first start); `resolveDisplayZone(settings)` names the zone the formatters use, for a label such as "07:00 Europe/Berlin". `TimeZone` accepts every zone the runtime knows, aliases like `Etc/UTC` and `Asia/Calcutta` included.
- The functions use date-fns with the locale of the language, `TZDate` of `@date-fns/tz` for the display zone and `Intl.NumberFormat` for numbers. A 12 h time uses the day period of the language (`2:05 PM`, `2:05 nachm.`); `1 234,5` groups with a no-break space.
- Lint forbids the ways around them outside `libs/shared/util`: `toLocaleString`, `toLocaleDateString`, `toLocaleTimeString`, `Intl.DateTimeFormat`, `Intl.NumberFormat`, `Intl.RelativeTimeFormat`, imports of `date-fns`, `@date-fns/tz` and `@date-fns/utc`, and the pipes and format functions of `@angular/common` (`DatePipe`, `DecimalPipe`, `PercentPipe`, `CurrencyPipe`, `CommonModule`, `formatDate`, `formatNumber`, …). No ESLint rule reads pipes in templates; without the import, `| date` and `| number` do not compile. The rules live in `tools/workspace-rules/src/format-restrictions.mjs`. Computed access (`Intl['NumberFormat']`) and dynamic `import()` get past them; reviews catch those.
- A config entry that sets `no-restricted-imports`, `no-restricted-syntax` or `no-restricted-properties` replaces their options for its files. Build such rules with `restrictionRules({ imports, syntax, properties })` from `format-restrictions.mjs`, which adds your restrictions to the format restrictions instead of dropping them.

## Security

- Agent output is untrusted: show it as Markdown only through `<ta-markdown>` of `@taube-bot/shared/markdown` (worker, DOMPurify, Trusted Types) or as plain text with `{{ }}`. Never write HTML into the DOM yourself: no `innerHTML`, `[innerHTML]`, `outerHTML`, `insertAdjacentHTML`, `document.write` and no `bypassSecurityTrust*`; a test of `tools/workspace-rules` fails on them. Never bind the `svg` input of `ng-icon` to data.
- The Content Security Policy is `CONTENT_SECURITY_POLICY` in `@taube-bot/shared/contracts` and has no inline script, no `eval` and no origin but this one. A feature that needs more (an inline script, a CDN, an image from another host) changes the policy in that one place and in the three that repeat it (see [Safe display of agent output](architecture.md#safe-display-of-agent-output)); a test keeps them equal. A new Trusted Types policy name goes into `TRUSTED_TYPES_POLICY` there too.
- Cookies are `Secure`, `HttpOnly` and `SameSite=Strict`. API and WebSocket check the origin.
- The service worker caches only the app shell, never `/api` or `/ws`.

## Data in the repository

- Use synthetic data in tests, fixtures, examples and screenshots. Never real chats, tokens, logs or personal data.

## Git

- Conventional Commits; the pull request title becomes the squash subject: `type(scope)!: description` with `feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci` or `chore`.
- `!` only for breaking changes.
