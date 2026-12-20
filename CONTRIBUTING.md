# Contributing to Taube Bot

This is a personal project. Issues with bugs, questions or ideas are welcome. Before you put work into a larger pull request, open an issue first: the design may already go another way.

## Set up and check your change

Use the Bun version in [package.json](package.json). Run these commands from the repository root.

```sh
bun install --frozen-lockfile
bun run check
bun run test
bun run e2e
```

[AGENTS.md](AGENTS.md) lists the structure and the conventions that checks and reviews enforce.

## Open a pull request

1. Branch from the latest `main` and open a pull request against `main`.
2. Use a Conventional Commits title such as `fix(server): reject an empty name`. Describe the change and how you checked it.
3. Use synthetic data in tests, fixtures and screenshots; never real chats, tokens or logs.

Report vulnerabilities through the [security policy](SECURITY.md), not in public issues.
