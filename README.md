# Taube Bot

A self-hosted AI assistant for a single user. It runs on a Linux host with Docker and lets several long-lived agents work for you, each in its own container and workspace. The agents are coding agents (Claude, Codex or Grok) driven through the [Taube](https://github.com/lorenzh/taube) CLI; you talk to them from a mobile PWA.

> **Status:** early. This is a personal project, built for one person's setup. You are welcome to use, fork or adapt it, but there is no support promise, no stable API and no release schedule yet. Right now the repository holds the workspace skeleton: an Angular app shell and a Hono server with a health check.

## Planned design

- One container per agent, started on demand and stopped after an idle time.
- Main agents orchestrate sub-agents through Taube and report back in the chat.
- A vault whose secrets agents can use as variables but never read.
- Passkey login, web push, routines, full-text search.
- A single launcher service is the only part with access to Docker.

## Stack

Nx workspace on Bun (no Node.js) · Angular (zoneless, signals) · Hono on Bun · Vitest, `bun:test` and Playwright · ESLint and Prettier.

## Start

Requirements: [Bun](https://bun.sh) (version in `package.json`). Node.js is not needed: `bunfig.toml` runs Nx, Angular and Playwright on Bun.

```sh
bun install --frozen-lockfile
bun run dev
```

The app runs on http://localhost:4200 and shows whether the server on http://localhost:8080 answers.

## Checks

```sh
bun run check   # lint, typecheck, format
bun run test    # unit tests (Vitest for the app, bun:test for the server)
bun run e2e     # Playwright, Chrome desktop and Pixel 7
```

## Documentation

The [docs](docs/README.md) describe the architecture, tech stack, conventions and tests.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Agent and contributor rules are in [AGENTS.md](AGENTS.md). Report security issues as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
