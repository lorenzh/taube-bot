import { describe, expect, it } from 'bun:test';
import { TAUBE_ERROR } from '../error-codes.constants';
import { TESTED_TAUBE_VERSIONS } from '../taube.constants';
import { checkTaubeVersion } from './check';

describe('checkTaubeVersion', () => {
  it('§10.3: a tested version passes', () => {
    const tested = TESTED_TAUBE_VERSIONS[0];

    expect(checkTaubeVersion(`${tested}\n`)).toEqual({
      ok: true,
      value: { version: tested, tested: true },
    });
  });

  it('§10.3: a version outside the tested list is reported, not refused', () => {
    expect(checkTaubeVersion('0.8.0\n')).toEqual({
      ok: true,
      value: { version: '0.8.0', tested: false },
    });
  });

  it('§10.3: output that is no version is invalid', () => {
    expect(checkTaubeVersion('taube: command not found')).toEqual({
      ok: false,
      code: TAUBE_ERROR.invalidOutput,
    });
  });
});
