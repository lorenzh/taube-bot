/** Matches any host: the X server listens only on its UNIX socket anyway. */
const FAMILY_WILD = 0xffff;
const COOKIE_NAME = 'MIT-MAGIC-COOKIE-1';

function field(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(2 + bytes.byteLength);
  new DataView(out.buffer).setUint16(0, bytes.byteLength);
  out.set(bytes, 2);
  return out;
}

/** One Xauthority entry (family, address, display, name, data), as `xauth` writes it. */
export function xauthorityFile(display: string, cookie: Uint8Array): Uint8Array {
  const enc = new TextEncoder();
  const family = new Uint8Array(2);
  new DataView(family.buffer).setUint16(0, FAMILY_WILD);
  return new Uint8Array(
    Buffer.concat([
      family,
      field(new Uint8Array(0)),
      field(enc.encode(display)),
      field(enc.encode(COOKIE_NAME)),
      field(cookie),
    ]),
  );
}
