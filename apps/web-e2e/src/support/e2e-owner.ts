import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { VirtualCredential } from './webauthn';

// The same place the server starts with (`start` target of apps/server, and the CI command).
const ROOT = join(import.meta.dirname, '../../../..');
const DATA_DIR = process.env['TAUBE_BOT_DATA'] ?? join(ROOT, 'tmp/e2e-data');
const OWNER_FILE = join(ROOT, 'tmp/e2e-auth/owner.json');

const SETUP_TOKEN_LINE = /^Setup token: (\S+)$/m;

/** Issues a setup token the way an operator does with shell access (spec §11.4, E21). */
export function issueSetupToken(dataDir = DATA_DIR): string {
  const output = execFileSync('bun', [join(ROOT, 'apps/server/src/admin.ts'), 'setup-token'], {
    cwd: ROOT,
    env: { ...process.env, TAUBE_BOT_DATA: dataDir },
    encoding: 'utf8',
  });
  const token = SETUP_TOKEN_LINE.exec(output)?.[1];
  if (token === undefined) throw new Error(`no setup token in the output of the admin command`);
  return token;
}

/** The first owner's passkey, kept from the setup so that every later test can sign in. */
export function saveOwnerCredential(credential: VirtualCredential): void {
  mkdirSync(dirname(OWNER_FILE), { recursive: true });
  writeFileSync(OWNER_FILE, JSON.stringify(credential));
}

export function readOwnerCredential(): VirtualCredential {
  try {
    return JSON.parse(readFileSync(OWNER_FILE, 'utf8')) as VirtualCredential;
  } catch {
    throw new Error(
      'No passkey of the e2e owner. The setup project saves it when it registers the owner; ' +
        'if the server already has an owner from an earlier run, delete tmp/e2e-data and ' +
        'tmp/e2e-auth and let Playwright start the server again.',
    );
  }
}
