import { beforeAll, describe, expect, it } from 'bun:test';
import { ESLint } from 'eslint';
import { join } from 'node:path';
import { readProjects, WORKSPACE_ROOT } from './workspace';

// Lints synthetic templates at paths of real projects with the real configs, so the test
// also proves that each Angular project config picks the rules up.

const TEXT_RULE = '@angular-eslint/template/i18n';
const LITERAL_RULE = 'taube-bot-template/no-literal-text';
const RULES = [TEXT_RULE, LITERAL_RULE];
const APP_TEMPLATE = 'apps/web/src/app/text-probe.html';
const UI_TEMPLATE = 'libs/shared/ui/src/lib/text-probe.html';
const UI_COMPONENT = 'libs/shared/ui/src/lib/text-probe.ts';
// Generated Spartan code, kept as Spartan writes it; it has no texts of its own.
const HELM_ROOT = 'libs/shared/helm';
const ESLINT_TIMEOUT_MS = 60_000;
const GRAPH_TIMEOUT_MS = 120_000;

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
    eslint = new ESLint({
      cwd: WORKSPACE_ROOT,
      ruleFilter: ({ ruleId }) => RULES.includes(ruleId),
    });
  });

  it.each([
    ['a text node', '<h2>Einstellungen</h2>'],
    ['fixed words around an interpolation', '<p>Server: {{ status() }}</p>'],
    ['a text attribute', '<a routerLink="/settings" aria-label="Einstellungen"></a>'],
    ['a text input of a component', '<ta-select-row label="Design" />'],
  ])(
    'flags %s',
    async (_name, template) => {
      expect(await findings(APP_TEMPLATE, template)).toEqual([TEXT_RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it.each([
    ['a literal bound to an input', `<ta-select-row [label]="'Design'" />`],
    ['a literal bound to an attribute', `<a [attr.aria-label]="'Einstellungen'"></a>`],
    ['a literal bound to a property', `<input [placeholder]="'Suchen'" />`],
    ['a literal in an interpolation', `<p>{{ 'Hallo Welt' }}</p>`],
    ['a literal in an attribute interpolation', `<p title="{{ 'Hallo' }}"></p>`],
    ['a key that is not translated', `<ta-select-row [label]="'settings.theme.label'" />`],
    ['a static value of an input', '<input type="submit" value="Senden" />'],
    ['a static value of a button', '<button type="button" value="Speichern"></button>'],
  ])(
    'flags %s',
    async (_name, template) => {
      expect(await findings(APP_TEMPLATE, template)).toEqual([LITERAL_RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'flags each literal of a condition',
    async () => {
      expect(await findings(APP_TEMPLATE, `<p>{{ ok() ? 'Ja' : 'Nein' }}</p>`)).toEqual([
        LITERAL_RULE,
        LITERAL_RULE,
      ]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'flags a fixed text in an inline template',
    async () => {
      expect(await findings(UI_COMPONENT, inlineTemplate('<p>Keine Treffer</p>'))).toEqual([
        TEXT_RULE,
      ]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'accepts translated texts, symbols and values that are code',
    async () => {
      const template = [
        "<h2>{{ 'settings.heading' | transloco }}</h2>",
        "<p>{{ 'startPage.serverStatus' | transloco: { status: (statusKey() | transloco) } }}</p>",
        '<p *transloco="let t">{{ t(\'settings.heading\') }}</p>',
        '<a [attr.aria-label]="\'app.settings\' | transloco" routerLink="/settings"></a>',
        '<ta-select-row [label]="\'settings.theme.label\' | transloco" />',
        '<span aria-hidden="true">›</span><span>✓</span>',
        '<button type="button" hlmBtn variant="ghost" size="icon" data-testid="close"></button>',
        '<button type="button" [variant]="\'ghost\'" [disabled]="state() === \'busy\'" (click)="choose(\'dark\')"></button>',
        '<section aria-labelledby="settings-device"></section>',
      ].join('\n');
      expect(await findings(UI_TEMPLATE, template)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it.each([
    ['a router link', `<a [routerLink]="'/settings'"></a>`],
    ['classes', `<p [class]="'flex gap-2'" [ngClass]="'muted'" [class.active]="'yes'"></p>`],
    ['a style', `<p [style.width]="'auto'"></p>`],
    [
      'a type, a name and a role',
      `<button [type]="'button'" [name]="'theme'" [role]="'radio'"></button>`,
    ],
    [
      'ARIA roles and states',
      `<p [attr.role]="'status'" [attr.aria-pressed]="'true'" [attr.aria-expanded]="'false'"></p>`,
    ],
    ['an includes check', `<button [disabled]="states().includes('busy')"></button>`],
    ['an in check', `<p [hidden]="'draft' in flags()"></p>`],
    ['pipe parameters', `<p>{{ 'chatPage.agent' | transloco: { id: 'taube' } }}</p>`],
    [
      'translate call parameters',
      `<p *transloco="let t">{{ t('chatPage.agent', { id: 'taube' }) }}</p>`,
    ],
    [
      'a condition of keys under the pipe',
      `<p>{{ (open() ? 'menu.close' : 'menu.open') | transloco }}</p>`,
    ],
  ])(
    'accepts %s',
    async (_name, template) => {
      expect(await findings(APP_TEMPLATE, template)).toEqual([]);
    },
    ESLINT_TIMEOUT_MS,
  );

  it(
    'still flags a condition that is not piped to transloco',
    async () => {
      const template = `<p>{{ (open() ? 'Zu' : 'menu.open') | uppercase }}</p>`;
      expect(await findings(APP_TEMPLATE, template)).toEqual([LITERAL_RULE, LITERAL_RULE]);
    },
    ESLINT_TIMEOUT_MS,
  );
});

describe('§10.4: every Angular project checks its templates for fixed text', () => {
  beforeAll(() => {
    eslint = new ESLint({
      cwd: WORKSPACE_ROOT,
      ruleFilter: ({ ruleId }) => RULES.includes(ruleId),
    });
  });

  it(
    'applies both rules in each web project except the Spartan helm',
    async () => {
      const roots = readProjects()
        .filter(({ tags, root }) => tags.includes('platform:web') && root !== HELM_ROOT)
        .map(({ root }) => root);
      const template = `<p>Hallo</p><p>{{ 'Welt' }}</p>`;
      const results = await Promise.all(
        roots.map(async (root) => [root, await findings(`${root}/src/text-probe.html`, template)]),
      );

      expect(roots).toContain('apps/web');
      expect(roots).toContain('libs/shared/ui');
      expect(Object.fromEntries(results)).toEqual(
        Object.fromEntries(roots.map((root) => [root, [TEXT_RULE, LITERAL_RULE]])),
      );
    },
    GRAPH_TIMEOUT_MS,
  );
});
