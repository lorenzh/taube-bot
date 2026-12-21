# @taube-bot/shared/ui

## Purpose

Domain-free UI components. Texts come from translation keys, never from the template.

## Public API

- `SelectRow` (`<ta-select-row>`): a choice from fixed values as a row with label, current value and `›`. A tap opens a bottom sheet; a choice applies at once and closes it. Inputs `label`, `options`, model `value`; lists of more than 12 options get a search field.
- `SelectOption`: `{ value, label, description }` of one option, as `translateOptions` of `@taube-bot/shared/i18n` returns it.

## Tests

`bun nx test shared-ui`: Vitest spec `select-row.spec.ts`.
