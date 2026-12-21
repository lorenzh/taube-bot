import { describe, expect, it } from 'bun:test';
import { setupHash, type SetupHashInput } from './setup-hash';

const BASE: SetupHashInput = {
  scriptDigest: 'digest-1',
  imageId: 'sha256:1111',
  containerId: 'c0ffee01',
};

describe('setupHash', () => {
  it('§3.4: stays the same for the same script, image and container', () => {
    expect(setupHash({ ...BASE })).toBe(setupHash(BASE));
  });

  it.each([
    ['script', { scriptDigest: 'digest-2' }],
    ['image', { imageId: 'sha256:2222' }],
    ['container', { containerId: 'c0ffee02' }],
  ])('§3.4: changes with a new %s', (_, change) => {
    expect(setupHash({ ...BASE, ...change })).not.toBe(setupHash(BASE));
  });
});
