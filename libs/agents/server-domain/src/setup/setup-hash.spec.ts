import { describe, expect, it } from 'bun:test';
import { setupHash, type SetupHashInput } from './setup-hash';

const BASE: SetupHashInput = {
  script: 'apt-get install -y jq\n',
  imageId: 'sha256:1111',
  containerId: 'c0ffee01',
};

describe('setupHash', () => {
  it('§3.4: stays the same for the same script, image and container', () => {
    expect(setupHash({ ...BASE })).toBe(setupHash(BASE));
  });

  it.each([
    ['script', { script: 'apt-get install -y jq ripgrep\n' }],
    ['image', { imageId: 'sha256:2222' }],
    ['container', { containerId: 'c0ffee02' }],
  ])('§3.4: changes with a new %s', (_, change) => {
    expect(setupHash({ ...BASE, ...change })).not.toBe(setupHash(BASE));
  });
});
