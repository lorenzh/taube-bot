// No fixed text in Angular templates (spec §10.4, U23): every text comes from a Transloco key,
// e.g. `{{ 'settings.heading' | transloco }}` or `[label]="'settings.theme.label' | transloco"`.
// angular-eslint's `i18n` rule finds text nodes, interpolations with fixed words and attributes
// whose value holds a letter. Without `checkId` it does not ask for the ids of Angular's own
// i18n. Its fix (`--fix`) adds Angular `i18n` markers instead of Transloco keys; such a marker
// silences the rule but fails at runtime, because the app has no `$localize`.
// `no-literal-text` adds what the rule does not see: string literals in bindings and
// interpolations and the static `value` of inputs and buttons.

import { noLiteralText } from './no-literal-text.mjs';

/**
 * Attributes whose values are names for code, not texts for people. The rule already skips
 * `class`, `id`, `name`, `role`, `type`, `routerLink` and others, and every empty, numeric or
 * boolean value.
 */
const CODE_ATTRIBUTES = [
  // Spartan helm inputs
  'variant',
  'size',
  'side',
  // Keyboard hint of a form field: `none` keeps a phone from capitalising a token
  'autocapitalize',
  // Keyboard layout of a number field
  'inputmode',
  // ARIA references and test hooks
  'aria-labelledby',
  'aria-describedby',
  'aria-controls',
  'data-testid',
];

export const noFixedTextRules = {
  'taube-bot-template/no-literal-text': 'error',
  '@angular-eslint/template/i18n': [
    'error',
    {
      checkId: false,
      checkDuplicateId: false,
      checkText: true,
      checkAttributes: true,
      ignoreAttributes: CODE_ATTRIBUTES,
    },
  ],
};

/** For the eslint.config.mjs of every Angular project with its own templates (not the Spartan helm). */
export const noFixedTextConfigs = [
  {
    files: ['**/*.html'],
    // The host page of the app is no Angular template; its title is the product name.
    ignores: ['**/src/index.html'],
    plugins: {
      'taube-bot-template': { rules: { 'no-literal-text': noLiteralText(CODE_ATTRIBUTES) } },
    },
    rules: noFixedTextRules,
  },
];
