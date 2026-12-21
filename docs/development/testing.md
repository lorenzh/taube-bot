# Testing

## Levels

| Level              | Tool                                                    | Where                                         | What                                                              |
| ------------------ | ------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------- |
| Server unit        | `bun:test`                                              | `*.spec.ts` beside the code                   | Domain logic, config, routes through `app.request()`              |
| Library unit       | `bun:test`                                              | `*.spec.ts` beside the code                   | Libraries without Angular: contracts, util, server code           |
| Workspace rules    | `bun:test`                                              | `tools/workspace-rules`                       | Import rules, format lint rules, architecture map                 |
| Deploy files       | `bun:test`                                              | `tools/deploy-checks`                         | Rights, networks and pins of Compose and the Dockerfiles          |
| App unit/component | Vitest through `@angular/build:unit-test`, jsdom        | `*.spec.ts` beside the code                   | Stores, helpers, components with `HttpTestingController`          |
| Server integration | `bun:test` with the real Taube CLI and `taube-test-acp` | `*.integration.spec.ts`, target `integration` | Chat and restart reconcile on a database, fake matches real Taube |
| E2E                | Playwright                                              | `apps/web-e2e/src`                            | Main flows in the real app against the real server                |

Run them with `bun nx test server`, `bun nx test web` and `bun run e2e`; `bun run test` runs all unit tests.

`bun run integration` runs the integration tests (`nx run-many -t integration`, about 35 s; Nx caches the result). They use `@taube-bot/platform/taube-testing`: the pinned Taube CLI and its test adapter run as local processes behind the launcher client, without Docker and on Linux only. The unit `test` targets skip `*.integration.spec.ts`. When a fake Taube learns a new behaviour, add a case to `fake-parity.integration.spec.ts` that compares it with the real CLI.

## Test first

Write a failing test, make it pass, then clean up. A bug fix starts with a test that shows the bug. Acceptance criteria of the design are written as tests first; the test name names the criterion.

## Which tests to write

A test is allowed when it shows one of these:

- an acceptance criterion of the design;
- a case that can happen in operation: input from outside (user, agent through `ta`, Taube output, launcher, network, clock, file system) or a transition the state machine allows;
- a real bug that occurred (regression test).

Do not test:

- what types or schemas already rule out. No tests with `null`, wrong types or unknown enum values inside the code. Invalid input is tested once, at the boundary where the schema rejects it;
- states and transitions that the container state machine or the queue rules do not allow;
- the behavior of frameworks and libraries (Angular, Hono, NgRx, Drizzle, Zod, Better Auth, Taube);
- the same behavior on several levels: logic in unit tests, the interplay in integration tests, only the main flows in E2E;
- values that do not occur. Parameterize only with real values, such as the three backends or the idle time limits 5 and 120 min.

Do not write defensive code for impossible cases either; let types rule them out.

Coverage is reported, never a gate, so it never forces artificial tests.

## E2E

- Chrome only: projects `desktop-chrome` and `android-chrome` (Pixel 7). No Firefox or Safari.
- Playwright starts the server and the app itself. Locally it runs them through Nx and reuses running dev servers; in CI (`CI=true`) it starts the server directly and the app in production mode.
- On a machine with its own Chromium that does not match Playwright's build, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.
- Every test also fails when the browser logs a Content Security Policy or Trusted Types violation (fixture `violations` in `support/signed-in.ts`); a test that provokes a refusal on purpose empties the list itself (`markdown.spec.ts`). Planned coverage: passkey login with a virtual WebAuthn authenticator, create an agent, chat with a streamed answer, continue or start over after a pause, sub-agent list with stop, vault entry without a visible value, routine, push subscription, offline view.

## Data

Use synthetic data in tests and fixtures. Never real chats, tokens, logs or personal data.
