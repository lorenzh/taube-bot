# Library README template

Every library under `libs/<group>/<name>` has a `README.md` in its folder. It is short (about 10 to 25 lines), in English, and written from the code. `tools/workspace-rules/src/lib-readme.spec.ts` fails when a library has no README or when it lacks one of the three headings below. Further headings are allowed but not needed.

```md
# @taube-bot/<path below libs>

## Purpose

One or two sentences: what the library does, plus the spec section if the code names one.

## Public API

A short list of the main exports of `src/index.ts`, one line each. For a route library: method, path and auth. Name a `testing` entry point here too.

## Tests

`bun nx test <project name>` and one line on what the specs cover. Say so if the library has no specs of its own and which project exercises it.
```

Rules:

- Take names from `src/index.ts` and the doc comments of the code. Never guess.
- Name the Nx project as `project.json` does (`agents-server-api`, `platform-db`, …).
- Update the README in the same change that changes the public API.
