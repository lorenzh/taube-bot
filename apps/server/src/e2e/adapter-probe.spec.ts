import { expect, it } from 'bun:test';
import { FIXED_SESSION_MODES, parseSurface } from '@taube-bot/platform/taube';
import { adapterProbe } from './adapter-probe';

it('§13: answers the test backend probe without invoking a provider CLI', () => {
  const result = parseSurface(adapterProbe(), 'claude');
  expect(result.ok && result.value.modeIds).toEqual([FIXED_SESSION_MODES.claude]);
});
