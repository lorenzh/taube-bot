import { describe, expect, it } from 'bun:test';
import {
  CONTENT_SECURITY_POLICY,
  CONTENT_SECURITY_POLICY_HEADER,
  TRUSTED_TYPES_POLICY,
} from './content-security-policy';

const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((entry) => entry.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe('§10.4: Content Security Policy', () => {
  it('allows only the Trusted Types policies the app creates', () => {
    const listed = directive(CONTENT_SECURITY_POLICY, 'trusted-types')?.split(' ');

    expect(listed).toEqual(Object.values(TRUSTED_TYPES_POLICY));
  });

  it('allows scripts, workers and connections of this origin only', () => {
    for (const name of ['script-src', 'worker-src', 'connect-src']) {
      expect(directive(CONTENT_SECURITY_POLICY, name)).toBe("'self'");
    }
    expect(directive(CONTENT_SECURITY_POLICY, 'default-src')).toBe("'none'");
  });

  it('adds frame-ancestors for the header, which a <meta> cannot carry', () => {
    expect(CONTENT_SECURITY_POLICY).not.toContain('frame-ancestors');
    expect(CONTENT_SECURITY_POLICY_HEADER).toBe(
      `${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'`,
    );
  });
});
