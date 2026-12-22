type Chunk = string | Uint8Array;
function resize(data: ArrayBuffer) {
  if (data.byteLength !== 4) throw Error('Invalid resize');
  const view = new DataView(data);
  const cols = view.getUint16(0),
    rows = view.getUint16(2);
  if (cols < 2 || rows < 1 || cols > 600 || rows > 300) throw Error('Invalid dimensions');
  return 'resize ' + cols + ' ' + rows + '\n';
}
function encode(desktop: boolean, data: string | ArrayBuffer) {
  const size = typeof data === 'string' ? Buffer.byteLength(data) : data.byteLength;
  if (size > 128 * 1024) throw Error('Frame too large');
  if (!desktop && typeof data !== 'string') return resize(data);
  if (desktop && typeof data === 'string') throw Error('Binary input required');
  const bytes = typeof data === 'string' ? Buffer.from(data) : Buffer.from(data);
  const lines = [];
  for (let i = 0; i < bytes.length; i += 8192)
    lines.push(bytes.subarray(i, i + 8192).toString('base64') + '\n');
  return lines.join('');
}
export function liveWire(desktop: boolean, send: (data: Chunk) => void) {
  let pending = '';
  let ready = false;
  const decoder = new TextDecoder();
  function accept(line: string) {
    if (!ready) {
      if (line !== 'READY') throw Error('Bridge unavailable');
      ready = true;
      return;
    }
    if (line.length > 16384 || !/^([a-zA-Z0-9+/]+)={0,2}$/.test(line) || line.length % 4 !== 0)
      throw Error('Invalid frame');
    const bytes = Buffer.from(line, 'base64');
    send(desktop ? bytes : decoder.decode(bytes, { stream: true }));
  }
  return {
    ready: () => ready,
    encode: (data: string | ArrayBuffer) => encode(desktop, data),
    feed(data: string) {
      const lines = (pending + data).split('\n');
      pending = lines.pop() ?? '';
      if (pending.length > 16384) throw Error('Frame too large');
      for (const line of lines) accept(line.replace(/\r$/, ''));
    },
  };
}
