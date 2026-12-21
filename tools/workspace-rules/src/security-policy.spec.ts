import { describe, expect, it } from 'bun:test';
import {
  CONTENT_SECURITY_POLICY,
  CONTENT_SECURITY_POLICY_HEADER,
} from '@taube-bot/shared/contracts';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_ROOT } from './workspace';

const read = (path: string) => readFileSync(join(WORKSPACE_ROOT, path), 'utf8');

describe('§10.4: the Content Security Policy is the same in every place that sends it', () => {
  it('is the policy of the <meta> in index.html', () => {
    const meta = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(
      read('apps/web/src/index.html'),
    );

    expect(meta?.[1]).toBe(CONTENT_SECURITY_POLICY);
  });

  it('is the header of the nginx example in docs/host-setup.md', () => {
    const header = `add_header Content-Security-Policy "${CONTENT_SECURITY_POLICY_HEADER}" always;`;

    expect(read('docs/host-setup.md')).toContain(header);
  });

  it('keeps scripts strict: no inline script, no eval, no other origin', () => {
    const scripts = /(?:^|; )script-src ([^;]*)/.exec(CONTENT_SECURITY_POLICY)?.[1];

    expect(scripts).toBe("'self'");
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe-eval');
    expect(CONTENT_SECURITY_POLICY).toContain("require-trusted-types-for 'script'");
  });

  it('leaves no inline <script> in index.html', () => {
    expect(read('apps/web/src/index.html')).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>/);
  });
});

// Writing HTML into the DOM by hand skips the Trusted Types policy of `@taube-bot/shared/markdown`.
// Angular's `[innerHTML]` binding and `bypassSecurityTrust*` skip the sanitizer in the same way.
const HTML_SINKS =
  /\b(?:innerHTML|outerHTML|insertAdjacentHTML|bypassSecurityTrust\w*)\b|document\.write/;
const ONLY_SINK_FILE = 'libs/shared/markdown/src/lib/sanitize/append-html.ts';

describe('§10.4: agent HTML enters the page through one place', () => {
  it('uses no HTML sink outside append-html.ts', async () => {
    const offenders: string[] = [];
    for (const pattern of ['{apps,libs}/**/*.ts', '{apps,libs}/**/*.html']) {
      for await (const file of new Glob(pattern).scan({ cwd: WORKSPACE_ROOT })) {
        const isTest = /\.spec\.ts$|-e2e\//.test(file);
        if (isTest || file.includes('node_modules') || file === ONLY_SINK_FILE) continue;
        if (HTML_SINKS.test(read(file))) offenders.push(file);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('finds the sink where it is allowed', () => {
    expect(read(ONLY_SINK_FILE)).toMatch(HTML_SINKS);
  });
});
