import { describe, expect, it } from 'bun:test';
import { addressBucket, isInSubnet } from './subnet';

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

describe('addressBucket', () => {
  it('§11.4: groups IPv6 clients by their /64 prefix', () => {
    expect(addressBucket('2001:db8:1:2::5')).toBe(addressBucket('2001:db8:1:2:ffff::9'));
    expect(addressBucket('2001:db8:1:3::5')).not.toBe(addressBucket('2001:db8:1:2::5'));
  });

  it('§11.4: keeps an IPv4 client, also IPv4-mapped, as its own address', () => {
    expect(addressBucket('203.0.113.7')).toBe('203.0.113.7');
    expect(addressBucket('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });
});
