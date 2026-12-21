/**
 * Encoded forms shorter than this are not masked: they would hide ordinary text. The raw
 * value is masked at any length (spec §5.3).
 */
const MIN_ENCODED_LENGTH = 4;

const toBase64Url = (base64: string) => base64.replaceAll('+', '-').replaceAll('/', '_');
const withoutPadding = (base64: string) => base64.replace(/=+$/, '');

/**
 * The characters of a base64 stream that depend on the value's bytes alone, when the value
 * starts `shift` bytes after a 3-byte boundary. `user:value` in a Basic-Auth header puts the
 * value at an offset, so its own base64 does not appear there; one of the three shifts does.
 */
function base64Core(bytes: Buffer, shift: number): string {
  const encoded = withoutPadding(Buffer.concat([Buffer.alloc(shift), bytes]).toString('base64'));
  const first = Math.ceil((shift * 8) / 6);
  const end = Math.floor(((shift + bytes.length) * 8) / 6);
  return encoded.slice(first, end);
}

function base64Forms(value: string): string[] {
  const bytes = Buffer.from(value, 'utf8');
  const plain = bytes.toString('base64');
  const forms = [plain, ...[0, 1, 2].map((shift) => base64Core(bytes, shift))];
  return forms.flatMap((form) => [form, toBase64Url(form), toBase64Url(withoutPadding(form))]);
}

const lowerHexEscapes = (text: string) =>
  text.replace(/%[0-9A-F]{2}/g, (escape) => escape.toLowerCase());

function urlForms(value: string): string[] {
  const encoded = encodeURIComponent(value);
  const form = encoded.replaceAll('%20', '+');
  return [encoded, lowerHexEscapes(encoded), form, lowerHexEscapes(form)];
}

function jsonForms(value: string): string[] {
  const escaped = JSON.stringify(value).slice(1, -1);
  return [escaped, escaped.replaceAll('/', '\\/')];
}

/**
 * What `vault run` masks of one value (spec §5.3): raw, base64 (also at the three byte
 * offsets inside a longer base64 text), base64url, URL-encoded and JSON-escaped. Longest first,
 * so at one position the longest form wins.
 */
export function maskPatterns(value: string): string[] {
  const encoded = [...base64Forms(value), ...urlForms(value), ...jsonForms(value)].filter(
    (form) => form.length >= MIN_ENCODED_LENGTH,
  );
  const patterns = new Set([value, ...encoded].filter((form) => form !== ''));
  return [...patterns].sort((left, right) => right.length - left.length);
}
