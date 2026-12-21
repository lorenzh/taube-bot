import { beforeAll, describe, expect, it } from 'bun:test';
import { ESLint } from 'eslint';
import { join } from 'node:path';
import { restrictionRules } from './format-restrictions.mjs';
import { WORKSPACE_ROOT } from './workspace';

// Lints synthetic code at paths of real projects with the real configs, so the
// test also proves that each project config picks up the root rules.

const SERVER_FILE = 'apps/server/src/format-probe.ts';
const WEB_FILE = 'apps/web/src/app/format-probe.ts';
const UTIL_FILE = 'libs/shared/util/src/format/format-probe.ts';
const FORMAT_RULES = ['no-restricted-imports', 'no-restricted-syntax', 'no-restricted-properties'];
const ESLINT_TIMEOUT_MS = 60_000;

let eslint: ESLint;

async function formatRulesFor(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(WORKSPACE_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
}

describe('§10.4, E74: formatting only through libs/shared/util', () => {
  beforeAll(() => {
    // Only the format rules run; the import rules need an Nx project graph.
    eslint = new ESLint({
      cwd: WORKSPACE_ROOT,
      ruleFilter: ({ ruleId }) => FORMAT_RULES.includes(ruleId),
    });
  });

  it.each([
    ['toLocaleDateString', 'export const day = new Date().toLocaleDateString();'],
    ['toLocaleTimeString', 'export const time = new Date().toLocaleTimeString();'],
    ['toLocaleString on a date', 'export const both = new Date().toLocaleString();'],
    ['toLocaleString on a number', 'export const size = (1234.5).toLocaleString();'],
  ])(
    'fails on %s',
    async (_name, code) => {
      expect(await formatRulesFor(SERVER_FILE, code)).toEqual(['no-restricted-syntax']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it.each([
    ['Intl.DateTimeFormat', "export const f = new Intl.DateTimeFormat('de');"],
    ['Intl.NumberFormat', "export const f = new Intl.NumberFormat('de');"],
    ['Intl.RelativeTimeFormat', "export const f = new Intl.RelativeTimeFormat('de');"],
    [
      'the device zone through Intl',
      'export const zone = Intl.DateTimeFormat().resolvedOptions();',
    ],
  ])(
    'fails on %s',
    async (_name, code) => {
      expect(await formatRulesFor(WEB_FILE, code)).toEqual(['no-restricted-properties']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it.each([
    ['date-fns', "export { format } from 'date-fns';"],
    ['a date-fns locale', "export { de } from 'date-fns/locale';"],
    ['@date-fns/tz', "export { TZDate } from '@date-fns/tz';"],
    ['@date-fns/utc', "export { UTCDate } from '@date-fns/utc';"],
    ['DatePipe', "export { DatePipe } from '@angular/common';"],
    ['DecimalPipe', "export { DecimalPipe } from '@angular/common';"],
    [
      'CommonModule, which brings the date and number pipes',
      "export { CommonModule } from '@angular/common';",
    ],
    ["Angular's formatDate", "export { formatDate } from '@angular/common';"],
  ])(
    'fails on an import of %s',
    async (_name, code) => {
      expect(await formatRulesFor(WEB_FILE, code)).toEqual(['no-restricted-imports']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'allows other imports from @angular/common',
    async () => {
      const code =
        "export { provideHttpClient } from '@angular/common/http';\nexport { NgOptimizedImage } from '@angular/common';";
      expect(await formatRulesFor(WEB_FILE, code)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'allows date-fns and Intl inside libs/shared/util',
    async () => {
      const code = [
        "export { format } from 'date-fns';",
        "export const f = new Intl.NumberFormat('de');",
        'export const day = new Date().toLocaleDateString();',
      ].join('\n');
      expect(await formatRulesFor(UTIL_FILE, code)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );
});

describe('§10.4, E74: later restrictions keep the format rules', () => {
  const extended = new ESLint({
    cwd: WORKSPACE_ROOT,
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ['**/*.js'],
        rules: restrictionRules({
          imports: { paths: [{ name: 'node:child_process', message: 'Synthetic extra rule.' }] },
          syntax: [{ selector: 'DebuggerStatement', message: 'Synthetic extra rule.' }],
          properties: [{ object: 'process', property: 'exit', message: 'Synthetic extra rule.' }],
        }),
      },
    ],
  });

  const rulesFor = async (code: string): Promise<string[]> => {
    const [result] = await extended.lintText(code, { filePath: join(WORKSPACE_ROOT, 'probe.js') });
    return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
  };

  it(
    'reports both the extra and the format restriction of each rule',
    async () => {
      const code = [
        "import { spawn } from 'node:child_process';",
        "import { format } from 'date-fns';",
        'debugger;',
        'new Date().toLocaleString();',
        'process.exit();',
        "new Intl.NumberFormat('de');",
        'export { spawn, format };',
      ].join('\n');
      expect(await rulesFor(code)).toEqual([
        'no-restricted-imports',
        'no-restricted-imports',
        'no-restricted-syntax',
        'no-restricted-syntax',
        'no-restricted-properties',
        'no-restricted-properties',
      ]);
    },
    ESLINT_TIMEOUT_MS,
  );
});

describe('test helpers only in spec files', () => {
  const testHelperImport = "export { createHarness } from '@taube-bot/auth/server-api/testing';";
  const importRules = new ESLint({
    cwd: WORKSPACE_ROOT,
    ruleFilter: ({ ruleId }) => ruleId === 'no-restricted-imports',
  });
  const rulesAt = async (file: string): Promise<string[]> => {
    const [result] = await importRules.lintText(testHelperImport, {
      filePath: join(WORKSPACE_ROOT, file),
    });
    return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
  };

  it(
    'fails on a test helper import in production code',
    async () => {
      expect(await rulesAt('apps/server/src/helper-probe.ts')).toEqual(['no-restricted-imports']);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'allows it in a spec file',
    async () => {
      expect(await rulesAt('apps/server/src/helper-probe.spec.ts')).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );
});
