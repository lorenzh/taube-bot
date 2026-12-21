import { beforeAll, describe, expect, it } from 'bun:test';
import { ESLint } from 'eslint';
import { join } from 'node:path';
import { WORKSPACE_ROOT } from './workspace';

// Lints synthetic templates at paths of real projects with the real configs, so the test
// also proves that each Angular project config picks the rule up.

const RULE = '@angular-eslint/template/i18n';
const APP_TEMPLATE = 'apps/web/src/app/text-probe.html';
const UI_TEMPLATE = 'libs/shared/ui/src/lib/text-probe.html';
const UI_COMPONENT = 'libs/shared/ui/src/lib/text-probe.ts';
const ESLINT_TIMEOUT_MS = 60_000;

let eslint: ESLint;

async function findings(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(WORKSPACE_ROOT, file) });
  return (result?.messages ?? []).map((message) => message.ruleId ?? 'parse-error');
}

function inlineTemplate(template: string): string {
  return [
    "import { Component } from '@angular/core';",
    '',
    `@Component({ selector: 'ta-text-probe', template: \`${template}\` })`,
    'export class TextProbe {}',
  ].join('\n');
}

describe('§10.4: no fixed text in templates', () => {
  beforeAll(() => {
    eslint = new ESLint({ cwd: WORKSPACE_ROOT, ruleFilter: ({ ruleId }) => ruleId === RULE });
  });

  it.each([
    ['a text node', '<h2>Einstellungen</h2>'],
    ['fixed words around an interpolation', '<p>Server: {{ status() }}</p>'],
    ['a text attribute', '<a routerLink="/settings" aria-label="Einstellungen"></a>'],
    ['a text input of a component', '<ta-select-row label="Design" />'],
  ])(
    'flags %s',
    async (_name, template) => {
      expect(await findings(APP_TEMPLATE, template)).toEqual([RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'flags a fixed text in an inline template',
    async () => {
      expect(await findings(UI_COMPONENT, inlineTemplate('<p>Keine Treffer</p>'))).toEqual([RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'accepts translated texts, symbols and attributes that name code',
    async () => {
      const template = [
        "<h2>{{ 'settings.heading' | transloco }}</h2>",
        '<a [attr.aria-label]="\'app.settings\' | transloco" routerLink="/settings"></a>',
        '<ta-select-row [label]="\'settings.theme.label\' | transloco" />',
        '<span aria-hidden="true">›</span><span>✓</span>',
        '<button type="button" hlmBtn variant="ghost" size="icon" data-testid="close"></button>',
        '<section aria-labelledby="settings-device"></section>',
      ].join('\n');
      expect(await findings(UI_TEMPLATE, template)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );
});
