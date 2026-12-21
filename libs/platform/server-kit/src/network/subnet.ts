import {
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
