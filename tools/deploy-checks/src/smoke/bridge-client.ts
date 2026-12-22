import { until } from './docker';

// Plays the server's side of `taube-live desktop`: a PTY exec, READY, base64 lines.

export interface BridgeClient {
  /** Everything the exec printed before the first LF, CR removed. */
  firstLine(): Promise<string>;
  /** Raw bytes decoded from every complete line after READY. */
  received(): Buffer;
  send(bytes: readonly number[] | Uint8Array): void;
  readonly exited: Promise<number>;
  output(): string;
  close(): void;
}

/** The base64 lines after READY as bytes; the last element is an unfinished line. */
const decodeLines = (lines: readonly string[]) =>
  Buffer.concat(
    lines
      .slice(1, -1)
      .filter(Boolean)
      .map((line) => Buffer.from(line, 'base64')),
  );

export function openBridge(
  container: string,
  mode: 'view' | 'control',
  execId: string,
  idle = '1',
) {
  let raw = '';
  const decoder = new TextDecoder();
  const terminal = new Bun.Terminal({
    cols: 200,
    rows: 50,
    data: (_terminal, data) => void (raw += decoder.decode(data, { stream: true })),
  });
  const argv = ['/usr/local/bin/taube-live', 'desktop', mode, '1280x800', idle];
  const child = Bun.spawn(
    ['docker', 'exec', '-it', '-e', `TAUBE_BOT_EXEC_ID=${execId}`, container, ...argv],
    {
      terminal,
    },
  );
  const lines = () => raw.replaceAll('\r', '').split('\n');
  const client: BridgeClient = {
    firstLine: () =>
      until('first line', async () => (raw.includes('\n') ? lines()[0] : undefined), 60_000),
    received: () => decodeLines(lines()),
    send: (bytes) => void terminal.write(`${Buffer.from(bytes).toString('base64')}\n`),
    exited: child.exited,
    output: () => raw,
    close() {
      child.kill();
      terminal.close();
    },
  };
  return client;
}

export interface ServerInit {
  readonly width: number;
  readonly height: number;
  readonly name: string;
}

/** RFB 3.8 with security None, as noVNC does it; returns the parsed ServerInit. */
export async function handshake(bridge: BridgeClient): Promise<ServerInit> {
  await until(
    'server version',
    async () => (bridge.received().byteLength >= 12 ? true : undefined),
    10_000,
  );
  const version = bridge.received().subarray(0, 12).toString('latin1');
  if (version !== 'RFB 003.008\n')
    throw new Error(`unexpected server version ${JSON.stringify(version)}`);
  bridge.send([...Buffer.from('RFB 003.008\n'), 1, 1]);
  // version 12, security list 2 (one type: None), result 4, ServerInit 24 + name
  const init = await until(
    'ServerInit',
    async () => {
      const data = bridge.received();
      if (data.byteLength < 42) return undefined;
      const nameLength = data.readUInt32BE(38);
      return data.byteLength >= 42 + nameLength ? data : undefined;
    },
    10_000,
  );
  if (init[12] !== 1 || init[13] !== 1) throw new Error('server offers more than security None');
  if (init.readUInt32BE(14) !== 0) throw new Error('security handshake failed');
  return {
    width: init.readUInt16BE(18),
    height: init.readUInt16BE(20),
    name: init.subarray(42, 42 + init.readUInt32BE(38)).toString('utf8'),
  };
}

const KEYSYM = (char: string) => char.charCodeAt(0);
const keyEvent = (down: boolean, char: string) => {
  const bytes = Buffer.alloc(8);
  bytes[0] = 4;
  bytes[1] = down ? 1 : 0;
  bytes.writeUInt32BE(KEYSYM(char), 4);
  return [...bytes];
};

export const typeKey = (bridge: BridgeClient, char: string) =>
  bridge.send([...keyEvent(true, char), ...keyEvent(false, char)]);
