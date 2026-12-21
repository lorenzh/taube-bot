import { describe, expect, it } from 'bun:test';
import { AGENT_API_ERROR } from '@taube-bot/agent-api/contracts';
import { AGENTS_ERROR } from '@taube-bot/agents/contracts';
import { AUDIT_ERROR } from '@taube-bot/audit/contracts';
import { AUTH_ERROR } from '@taube-bot/auth/contracts';
import { CHAT_ERROR } from '@taube-bot/chat/contracts';
import { DB_ERROR } from '@taube-bot/platform/db';
import { LAUNCHER_CLIENT_ERROR } from '@taube-bot/platform/launcher-client';
import { LAUNCHER_ERROR } from '@taube-bot/platform/launcher-contracts';
import { REALTIME_ERROR } from '@taube-bot/platform/realtime/contracts';
import { SERVER_KIT_ERROR } from '@taube-bot/platform/server-kit';
import { TAUBE_ERROR } from '@taube-bot/platform/taube';
import { QUEUE_ERROR } from '@taube-bot/queue/contracts';
import { RUNTIME_ERROR } from '@taube-bot/runtime/contracts';
import { SETTINGS_ERROR } from '@taube-bot/settings/contracts';
import { LANGUAGES, SHARED_ERROR } from '@taube-bot/shared/contracts';
import { VAULT_ERROR } from '@taube-bot/vault/contracts';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORKSPACE_ROOT } from './workspace';

// Checks that the app's texts match code that lives outside the app: the error catalogs the
// server sends codes from, and the inline script of index.html. The translations are loaded
// by path, because this tool runs on the server side and may not import web libraries.

const TRANSLATIONS = 'libs/shared/i18n/src/lib/translations';

/** Catalogs whose codes reach the app, by file. */
const VISIBLE_CATALOGS: Record<string, Readonly<Record<string, string>>> = {
  'libs/shared/contracts/src/error-codes.constants.ts': SHARED_ERROR,
  'libs/agents/contracts/src/error-codes.constants.ts': AGENTS_ERROR,
  'libs/auth/contracts/src/error-codes.constants.ts': AUTH_ERROR,
  // The audit view shows why an event was refused.
  'libs/audit/contracts/src/error-codes.constants.ts': AUDIT_ERROR,
  'libs/queue/contracts/src/error-codes.constants.ts': QUEUE_ERROR,
  // Answers of the chat API and the codes of failed turns and notices on chat messages.
  'libs/chat/contracts/src/error-codes.constants.ts': CHAT_ERROR,
  // The vault pages show why a change was refused (spec §5.2).
  'libs/vault/contracts/src/error-codes.constants.ts': VAULT_ERROR,
  // Memory settings of the runtime are checked while the user edits them.
  'libs/runtime/contracts/src/error-codes.constants.ts': RUNTIME_ERROR,
  // The settings page shows why a server setting was not saved.
  'libs/settings/contracts/src/error-codes.constants.ts': SETTINGS_ERROR,
  // A failed migration stops the server, and /health reports the code (spec §10.4).
  'libs/platform/db/src/error-codes.constants.ts': DB_ERROR,
  // The WebSocket closes with `realtime.session-ended` as its reason, which the app shows.
  'libs/platform/realtime/contracts/src/error-codes.constants.ts': REALTIME_ERROR,
};

/** Catalogs the app never sees, with the reason. */
const HIDDEN_CATALOGS: Record<string, Readonly<Record<string, string>>> = {
  // Startup only: an invalid configuration stops the server before it answers any request.
  'libs/platform/server-kit/src/error-codes.constants.ts': SERVER_KIT_ERROR,
  // Internal: only the server calls the launcher API and answers the app with its own codes.
  'libs/platform/launcher-contracts/src/error-codes.constants.ts': LAUNCHER_ERROR,
  // Internal: the client's own codes stay between server and launcher.
  'libs/platform/launcher-client/src/error-codes.constants.ts': LAUNCHER_CLIENT_ERROR,
  // Internal: what goes wrong between the server and the Taube CLI in an agent container; the
  // chat shows its own codes for a failed run.
  'libs/platform/taube/src/error-codes.constants.ts': TAUBE_ERROR,
  // Internal: the agent API answers `ta` inside an agent container; the app never calls it.
  'libs/agent-api/contracts/src/error-codes.constants.ts': AGENT_API_ERROR,
};

async function loadTranslation(language: string): Promise<unknown> {
  const module = (await import(join(WORKSPACE_ROOT, TRANSLATIONS, `${language}.ts`))) as Record<
    string,
    unknown
  >;
  return module[language];
}

function textAt(translation: unknown, key: string): unknown {
  return key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        typeof node === 'object' && node !== null ? Reflect.get(node, part) : undefined,
      translation,
    );
}

describe('§10.4: the app translates the error codes it can see', () => {
  it('names every error catalog of the workspace as visible or hidden', () => {
    const files = [
      ...new Glob('{libs,apps}/**/src/**/error-codes.constants.ts').scanSync(WORKSPACE_ROOT),
    ];

    expect(files.sort()).toEqual(
      [...Object.keys(VISIBLE_CATALOGS), ...Object.keys(HIDDEN_CATALOGS)].sort(),
    );
  });

  it.each([...LANGUAGES])('has a text for every visible code in %s', async (language) => {
    const translation = await loadTranslation(language);
    const codes = Object.values(VISIBLE_CATALOGS).flatMap((catalog) => Object.values(catalog));

    const missing = codes.filter(
      (code) => typeof textAt(translation, `errors.${code}`) !== 'string',
    );

    expect(missing).toEqual([]);
  });
});

describe('§11.3: the inline script of index.html knows every language', () => {
  it('lists the languages of LANGUAGES', () => {
    const html = readFileSync(join(WORKSPACE_ROOT, 'apps/web/src/index.html'), 'utf8');
    const list = /\[([^\]]*)\]\.includes\(device\.language\)/.exec(html)?.[1] ?? '';

    expect(list.split(',').map((entry) => entry.trim().replaceAll("'", ''))).toEqual([
      ...LANGUAGES,
    ]);
  });
});
