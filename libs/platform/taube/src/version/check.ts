import { err, ok } from '@taube-bot/shared/contracts';
import type { ParseResult } from '../parse/json';
import { TAUBE_ERROR } from '../error-codes.constants';
import { TESTED_TAUBE_VERSIONS } from '../taube.constants';

/** `taube --version` prints one release, such as `0.8.0` or `0.8.1-next.270`. */
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export interface VersionCheck {
  readonly version: string;
  /** False when the release is outside `TESTED_TAUBE_VERSIONS`: the server warns, it does not refuse (spec §10.3). */
  readonly tested: boolean;
}

const isTested = (version: string): boolean =>
  (TESTED_TAUBE_VERSIONS as readonly string[]).includes(version);

export function checkTaubeVersion(stdout: string): ParseResult<VersionCheck> {
  const version = stdout.trim();
  return VERSION.test(version)
    ? ok({ version, tested: isTested(version) })
    : err(TAUBE_ERROR.invalidOutput);
}
