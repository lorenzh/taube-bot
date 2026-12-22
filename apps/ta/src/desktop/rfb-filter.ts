// Client-to-server RFB filter of the desktop bridge. The bridge, not the UI, decides
// what reaches the VNC server: view mode drops every input event, both modes drop
// clipboard text and resizes. Anything the filter cannot size fails closed.

export type RfbMode = 'view' | 'control';

export class RfbViolation extends Error {
  override readonly name = 'RfbViolation';
}

/** RFB 3.7 and 3.8 only: both have the client pick the security type. */
const VERSION = /^RFB 003\.00[78]\n$/;
const SECURITY_NONE = 1;
const SHARED = 1;
const MAX_CUT_TEXT_BYTES = 1024 * 1024;
const MAX_FENCE_BYTES = 64;
/** ExtendedClipboard (0xc0a1e5ce) and xvp: the server must never offer them to the client. */
const BLOCKED_ENCODINGS = new Set([0xc0a1e5ce | 0, -309]);

type Action = 'forward' | 'drop' | 'input' | 'encodings';

interface Rule {
  /** Bytes needed before `size` can read the length. */
  readonly header: number;
  size(view: DataView): number;
  readonly action: Action;
}

const fixed = (size: number, action: Action): Rule => ({ header: size, size: () => size, action });

function cutTextSize(view: DataView): number {
  const length = Math.abs(view.getInt32(4));
  if (length > MAX_CUT_TEXT_BYTES) throw new RfbViolation('clipboard message too large');
  return 8 + length;
}

function fenceSize(view: DataView): number {
  const length = view.getUint8(8);
  if (length > MAX_FENCE_BYTES) throw new RfbViolation('fence payload too large');
  return 9 + length;
}

function qemuSize(view: DataView): number {
  if (view.getUint8(1) !== 0) throw new RfbViolation('unsupported QEMU message');
  return 12;
}

const RULES: ReadonlyMap<number, Rule> = new Map([
  [0, fixed(20, 'forward')],
  [2, { header: 4, size: (view: DataView) => 4 + 4 * view.getUint16(2), action: 'encodings' }],
  [3, fixed(10, 'forward')],
  [4, fixed(8, 'input')],
  [5, fixed(6, 'input')],
  [6, { header: 8, size: cutTextSize, action: 'drop' }],
  [150, fixed(10, 'forward')],
  [248, { header: 9, size: fenceSize, action: 'forward' }],
  [251, { header: 8, size: (view: DataView) => 8 + 16 * view.getUint8(6), action: 'drop' }],
  [255, { header: 2, size: qemuSize, action: 'input' }],
] satisfies [number, Rule][]);

function withoutBlockedEncodings(message: Uint8Array): Uint8Array {
  const view = new DataView(message.buffer, message.byteOffset, message.byteLength);
  const kept: number[] = [];
  for (let offset = 4; offset < message.byteLength; offset += 4) {
    const encoding = view.getInt32(offset);
    if (!BLOCKED_ENCODINGS.has(encoding)) kept.push(encoding);
  }
  const out = new DataView(new ArrayBuffer(4 + 4 * kept.length));
  out.setUint8(0, 2);
  out.setUint16(2, kept.length);
  kept.forEach((encoding, index) => out.setInt32(4 + 4 * index, encoding));
  return new Uint8Array(out.buffer);
}

function apply(action: Action, mode: RfbMode, message: Uint8Array): Uint8Array | undefined {
  if (action === 'forward') return message;
  if (action === 'encodings') return withoutBlockedEncodings(message);
  if (action === 'input' && mode === 'control') return message;
  return undefined;
}

/** Length of the next message, or `undefined` while more bytes are needed to tell. */
function messageSize(buffer: Uint8Array): number | undefined {
  const type = buffer[0];
  if (type === undefined) return undefined;
  const rule = RULES.get(type);
  if (rule === undefined) throw new RfbViolation(`unknown client message ${type}`);
  if (buffer.byteLength < rule.header) return undefined;
  return rule.size(new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength));
}

type Phase = 'version' | 'security' | 'init' | 'messages' | 'failed';

function handshake(phase: Phase, bytes: Uint8Array): Uint8Array {
  if (phase === 'version') {
    if (!VERSION.test(new TextDecoder().decode(bytes))) throw new RfbViolation('bad version');
    return bytes;
  }
  if (phase === 'security' && bytes[0] !== SECURITY_NONE) throw new RfbViolation('bad security');
  return phase === 'init' ? Uint8Array.of(SHARED) : bytes;
}

const NEXT: Record<'version' | 'security' | 'init', Phase> = {
  version: 'security',
  security: 'init',
  init: 'messages',
};

export interface RfbFilter {
  /** The bytes to forward for `chunk`; throws `RfbViolation`, also on every later call. */
  push(chunk: Uint8Array): Uint8Array[];
}

export function createClientFilter(mode: RfbMode): RfbFilter {
  let phase: Phase = 'version';
  let buffer = new Uint8Array(0);

  function next(): Uint8Array | undefined | null {
    if (phase === 'failed') throw new RfbViolation('stream already rejected');
    const size = phase === 'version' ? 12 : phase === 'messages' ? messageSize(buffer) : 1;
    if (size === undefined || buffer.byteLength < size) return null;
    const bytes = buffer.slice(0, size);
    buffer = buffer.slice(size);
    if (phase === 'messages')
      return apply(RULES.get(bytes[0] ?? -1)?.action ?? 'drop', mode, bytes);
    const out = handshake(phase, bytes);
    phase = NEXT[phase];
    return out;
  }

  return {
    push(chunk) {
      const joined = new Uint8Array(buffer.byteLength + chunk.byteLength);
      joined.set(buffer);
      joined.set(chunk, buffer.byteLength);
      buffer = joined;
      const out: Uint8Array[] = [];
      try {
        for (let part = next(); part !== null; part = next()) if (part) out.push(part);
      } catch (error) {
        phase = 'failed';
        throw error;
      }
      return out;
    },
  };
}
