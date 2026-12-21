import {
  convertIPv4BinaryToString,
  convertIPv4MappedIPv6ToIPv4,
  convertIPv4ToBinary,
  convertIPv6ToBinary,
  distinctRemoteAddr,
  isIPv4MappedIPv6,
} from 'hono/utils/ipaddr';

const IPV4_BITS = 32;
const IPV6_BITS = 128;

interface BinaryAddress {
  readonly bits: number;
  readonly value: bigint;
}

/** An IPv4-mapped IPv6 address (`::ffff:172.21.0.2`) counts as IPv4, as Bun reports it. */
function toBinary(address: string): BinaryAddress | undefined {
  switch (distinctRemoteAddr(address)) {
    case 'IPv4':
      return { bits: IPV4_BITS, value: convertIPv4ToBinary(address) };
    case 'IPv6': {
      const value = convertIPv6ToBinary(address);
      return isIPv4MappedIPv6(value)
        ? { bits: IPV4_BITS, value: convertIPv4MappedIPv6ToIPv4(value) }
        : { bits: IPV6_BITS, value };
    }
    default:
      return undefined;
  }
}

/** Whether `address` lies in `cidr` (e.g. `172.21.0.0/16`); config checks the CIDR at start. */
export function isInSubnet(address: string, cidr: string): boolean {
  const [base = '', prefix = ''] = cidr.split('/');
  const network = toBinary(base);
  const candidate = toBinary(address);
  if (network === undefined || candidate?.bits !== network.bits) return false;
  const hostBits = BigInt(network.bits - Number(prefix));
  return candidate.value >> hostBits === network.value >> hostBits;
}

/** Bits of an IPv6 prefix that one subscriber usually holds whole. */
const IPV6_SUBSCRIBER_PREFIX = 64n;

/**
 * Key under which a client is counted, e.g. by `rateLimit`: an IPv4 address itself, an
 * IPv6 address by its /64 prefix, since one client can use every address in it.
 */
export function addressBucket(address: string): string {
  const binary = toBinary(address);
  if (binary === undefined) return address;
  if (binary.bits === IPV4_BITS) return convertIPv4BinaryToString(binary.value);
  return `${(binary.value >> IPV6_SUBSCRIBER_PREFIX).toString(16)}::/64`;
}
