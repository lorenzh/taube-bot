# @taube-bot/shared/i18n

## Purpose

Transloco setup of the app (spec §10.4): one build, the language switches at runtime, German is the start and fallback language. The German fallback loads synchronously. English loads separately and is prefetched by the service worker. Holds the root translations in `src/lib/translations/de.ts` and `en.ts`.

## Public API

- `provideI18n()`: the providers for the app config.
- `DEFAULT_LANGUAGE`: start and fallback language.
- `errorMessageKey(code)`, `translateError(transloco, code)`, `ErrorMessagePipe` (`{{ code | errorMessage }}`): the translated message of a server error code; an unknown code shows a general text with the raw code.
- `translateOptions(prefix, values)`, `TranslatedOption`: a signal of label and description for fixed values, from the keys `<prefix>.<value>.label` and `.description`; call it in an injection context.

## Tests

`bun nx test shared-i18n`: `error-message.spec.ts`.
