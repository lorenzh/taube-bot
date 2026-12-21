import { describe, expect, it } from 'bun:test';
import { isInSubnet } from './subnet';

describe('isInSubnet', () => {
  it('§11.5: matches an address of the edge network', () => {
    expect(isInSubnet('172.21.0.2', '172.21.0.0/16')).toBe(true);
  });

  it('§11.5: matches an IPv4-mapped address as IPv4', () => {
    expect(isInSubnet('::ffff:172.21.0.2', '172.21.0.0/16')).toBe(true);
  });

  it('§11.5: does not match an address outside the edge network', () => {
    expect(isInSubnet('192.168.1.20', '172.21.0.0/16')).toBe(false);
    expect(isInSubnet('fd00::1', '172.21.0.0/16')).toBe(false);
  });

  it('§11.5: matches an IPv6 address of an IPv6 edge network', () => {
    expect(isInSubnet('fd00:21::5', 'fd00:21::/64')).toBe(true);
    expect(isInSubnet('fd00:22::5', 'fd00:21::/64')).toBe(false);
  });
});
