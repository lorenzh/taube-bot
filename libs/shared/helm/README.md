# @taube-bot/shared/helm

## Purpose

Spartan `helm` components (Angular, styled with Tailwind) that the app uses, one secondary entry point per component. The root entry point is empty on purpose.

## Public API

- `@taube-bot/shared/helm/button`: `HlmButton`, `HlmButtonImports`.
- `@taube-bot/shared/helm/input`: `HlmInput`, `HlmInputImports`.
- `@taube-bot/shared/helm/sheet`: `HlmSheet` and its parts (content, header, title, …), `HlmSheetImports`.
- `@taube-bot/shared/helm/utils`: `hlm` (class merging that resolves Tailwind conflicts).
- `@taube-bot/shared/helm/utils/overlay`: `provideSpartanHlm` (CDK overlay defaults). The app provides it only in the lazy route that opens an overlay, because it adds the CDK overlay to whatever bundle imports it.

## Tests

No tests of its own: it holds generated Spartan code. `bun nx typecheck ui-helm` checks it, and the specs of `shared-ui` use it.
