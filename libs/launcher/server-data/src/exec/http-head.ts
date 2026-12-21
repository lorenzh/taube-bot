const HEAD_END = '\r\n\r\n';

/** Status code of a raw HTTP answer, once its head is complete. */
export interface HttpHead {
  readonly status: number;
  /** Bytes after the head: the first bytes of the hijacked stream. */
  readonly rest: Uint8Array;
}

/** Finds the end of the head in the bytes received so far; undefined while incomplete. */
export function parseHttpHead(bytes: Uint8Array): HttpHead | undefined {
  const text = new TextDecoder('latin1').decode(bytes);
  const end = text.indexOf(HEAD_END);
  if (end === -1) {
    return undefined;
  }
  const status = Number(text.slice(0, text.indexOf('\r\n')).split(' ')[1]);
  return { status, rest: bytes.subarray(end + HEAD_END.length) };
}

/** A raw HTTP/1.1 request with a JSON body that asks Docker to hijack the connection. */
export function upgradeRequest(path: string, body: unknown): string {
  const json = JSON.stringify(body);
  return [
    `POST ${path} HTTP/1.1`,
    'Host: docker',
    'Content-Type: application/json',
    `Content-Length: ${Buffer.byteLength(json)}`,
    'Connection: Upgrade',
    'Upgrade: tcp',
    '',
    json,
  ].join('\r\n');
}
