# @taube-bot/shared/helm

## Purpose

Spartan `helm` components (Angular, styled with Tailwind) that the app uses, one secondary entry point per component. The root entry point is empty on purpose.

## Public API

- `@taube-bot/shared/helm/button`: `HlmButton`, `HlmButtonImports`.
- `@taube-bot/shared/helm/input`: `HlmInput`, `HlmInputImports`.
- `@taube-bot/shared/helm/sheet`: `HlmSheet` and its parts (content, header, title, …), `HlmSheetImports`.
- `@taube-bot/shared/helm/utils`: `hlm` (class merging that resolves Tailwind conflicts).
- `@taube-bot/shared/helm/utils/overlay`: `provideSpartanHlm` (CDK overlay defaults, `usePopover: false`). The app provides it in `apps/web/src/app/settings.routes.ts`, the lazy route of the page that opens sheets. Provide it in the lazy route of any other overlay page too, never at the root: it adds the CDK overlay to the initial bundle.

## Tests

No tests of its own: it holds generated Spartan code. `bun nx typecheck ui-helm` checks it, and the specs of `shared-ui` use it.
