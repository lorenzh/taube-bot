// Dates, times and numbers are formatted only through the format functions of
// libs/shared/util (spec §10.4, E74). These rules forbid the ways around them
// everywhere else. Angular templates have no rule for pipes; forbidding the
// imports of DatePipe, DecimalPipe and CommonModule keeps `| date` and
// `| number` from compiling instead.

const USE_FORMAT_FUNCTIONS = 'Format through @taube-bot/shared/util (spec §10.4, E74).';

const ANGULAR_FORMATTING = [
  'CommonModule',
  'DatePipe',
  'DecimalPipe',
  'PercentPipe',
  'CurrencyPipe',
  'formatDate',
  'formatNumber',
  'formatPercent',
  'formatCurrency',
];

const INTL_FORMATTERS = ['DateTimeFormat', 'NumberFormat', 'RelativeTimeFormat'];

const FORMAT_IMPORT_PATHS = [
  { name: '@angular/common', importNames: ANGULAR_FORMATTING, message: USE_FORMAT_FUNCTIONS },
];

// Not a format rule, but it lives here because `restrictionRules` owns the options of
// `no-restricted-syntax` (`no-restricted-imports` cannot allow `import * as z` while it
// forbids the name `z`): the named `z` export of zod defeats tree-shaking of zod in the app
// build (initial bundle 852 kB instead of 508 kB). It applies in every project,
// libs/shared/util included.
const USE_ZOD_NAMESPACE =
  "Import zod as a namespace: `import * as z from 'zod'` (docs/development/conventions.md).";

const ZOD_SYNTAX = [
  {
    selector: "ImportDeclaration[source.value='zod'] > ImportSpecifier[imported.name='z']",
    message: USE_ZOD_NAMESPACE,
  },
  {
    selector: "ExportNamedDeclaration[source.value='zod'] > ExportSpecifier[local.name='z']",
    message: USE_ZOD_NAMESPACE,
  },
];

const FORMAT_IMPORT_PATTERNS = [
  {
    group: [
      'date-fns',
      'date-fns/*',
      '@date-fns/tz',
      '@date-fns/tz/*',
      '@date-fns/utc',
      '@date-fns/utc/*',
    ],
    message: USE_FORMAT_FUNCTIONS,
  },
];

// Secondary entries named `testing` hold test helpers (software passkeys, harnesses);
// production code must not ship them.
const TEST_HELPER_PATTERNS = [
  {
    group: ['@taube-bot/**/testing'],
    message: 'Test helpers belong in *.spec.ts files only.',
  },
];

const FORMAT_SYNTAX = [
  {
    selector: 'CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]',
    message: USE_FORMAT_FUNCTIONS,
  },
];

const FORMAT_PROPERTIES = INTL_FORMATTERS.map((property) => ({
  object: 'Intl',
  property,
  message: USE_FORMAT_FUNCTIONS,
}));

/**
 * Options of `no-restricted-imports`, `no-restricted-syntax` and
 * `no-restricted-properties` with the format restrictions included. A flat
 * config entry that sets one of these rules replaces its options for the files
 * it matches, so every later entry must build them here and pass its own
 * restrictions as `extra`; otherwise it silently drops the format rules.
 * `allowFormatting` leaves them out (libs/shared/util only). The ban on test helper
 * imports is included too; `allowTestHelpers` leaves it out (spec files only).
 * The zod import rule always applies.
 *
 * @param {{ imports?: { paths?: object[], patterns?: object[] }, syntax?: object[], properties?: object[] }} [extra]
 * @param {{ allowFormatting?: boolean, allowTestHelpers?: boolean }} [options]
 * @returns {import('eslint').Linter.RulesRecord}
 */
export function restrictionRules(
  extra = {},
  { allowFormatting = false, allowTestHelpers = false } = {},
) {
  const format = allowFormatting
    ? { paths: [], patterns: [], syntax: [], properties: [] }
    : {
        paths: FORMAT_IMPORT_PATHS,
        patterns: FORMAT_IMPORT_PATTERNS,
        syntax: FORMAT_SYNTAX,
        properties: FORMAT_PROPERTIES,
      };
  const imports = {
    paths: [...format.paths, ...(extra.imports?.paths ?? [])],
    patterns: [
      ...format.patterns,
      ...(allowTestHelpers ? [] : TEST_HELPER_PATTERNS),
      ...(extra.imports?.patterns ?? []),
    ],
  };
  const hasImports = imports.paths.length + imports.patterns.length > 0;
  return {
    'no-restricted-imports': hasImports ? ['error', imports] : 'off',
    'no-restricted-syntax': listRule([...ZOD_SYNTAX, ...format.syntax, ...(extra.syntax ?? [])]),
    'no-restricted-properties': listRule([...format.properties, ...(extra.properties ?? [])]),
  };
}

// A rule given only a severity keeps the options of an earlier entry, so an
// empty list must turn the rule off.
/** @param {object[]} entries @returns {import('eslint').Linter.RuleEntry} */
function listRule(entries) {
  return entries.length > 0 ? ['error', ...entries] : 'off';
}

/** Flat config entries for the root config. */
export const formatRestrictionConfigs = [
  {
    files: ['**/*.ts', '**/*.mts', '**/*.cts', '**/*.js', '**/*.mjs'],
    rules: restrictionRules(),
  },
  {
    files: ['**/*.spec.ts'],
    rules: restrictionRules({}, { allowTestHelpers: true }),
  },
];

/** For libs/shared/util only: the one place that formats with these APIs. */
export const formatFunctionsHomeConfig = {
  files: ['**/*.ts'],
  rules: restrictionRules({}, { allowFormatting: true }),
};
