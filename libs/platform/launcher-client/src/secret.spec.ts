import { afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LAUNCHER_CLIENT_ERROR } from './error-codes.constants';
import { LAUNCHER_SECRET_FILE, loadLauncherSecret } from './secret';

const SECRET = 'synthetic-launcher-secret-0123456789';
const dirs: string[] = [];

function secretsDir(content?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-client-'));
  dirs.push(dir);
  if (content !== undefined) writeFileSync(join(dir, LAUNCHER_SECRET_FILE), content);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

describe('loadLauncherSecret', () => {
  it('§8.1: reads launcher.secret and drops the trailing newline', async () => {
    expect(await loadLauncherSecret(secretsDir(`${SECRET}\n`))).toEqual({
      ok: true,
      value: SECRET,
    });
  });

  it('§8.1: a missing file is secret-missing', async () => {
    expect(await loadLauncherSecret(secretsDir())).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.secretMissing,
    });
  });

  it('§8.1: a secret shorter than 32 characters is invalid, like at the launcher', async () => {
    expect(await loadLauncherSecret(secretsDir('too-short\n'))).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.secretInvalid,
    });
  });

  it('§8.1: a secret path that cannot be read as a file is invalid, not missing', async () => {
    const dir = secretsDir();
    mkdirSync(join(dir, LAUNCHER_SECRET_FILE));

    expect(await loadLauncherSecret(dir)).toEqual({
      ok: false,
      code: LAUNCHER_CLIENT_ERROR.secretInvalid,
    });
  });
});
