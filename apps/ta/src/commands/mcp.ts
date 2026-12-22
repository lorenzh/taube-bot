import * as z from 'zod';
import type { Io } from '../io';

interface Provider {
  name: string;
  tools: { name: string; description: string; inputSchema: unknown }[];
  invoke(
    io: Io,
    action: string,
    fields: unknown,
  ): Promise<ToolValue | undefined>;
}

/** A tool result; an `image` becomes an MCP image item beside the JSON of the rest. */
interface ToolValue {
  error?: string | null | undefined;
  image?: { data: string; mimeType: string } | undefined;
}

function content({ image, ...rest }: ToolValue) {
  const text = { type: 'text', text: JSON.stringify(rest) };
  return image ? [{ type: 'image', data: image.data, mimeType: image.mimeType }, text] : [text];
}

const request = z.object({
  jsonrpc: z.literal('2.0'),
  method: z.string(),
  id: z.union([z.int(), z.string()]).optional(),
  params: z.unknown().optional(),
});
export const args = z.record(z.string(), z.unknown());
const call = z.object({ name: z.string(), arguments: args.optional() });
const init = z.object({ protocolVersion: z.string() });
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const error = (code: number, message: string) => ({ error: { code, message } });

function parse(line: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line));
  } catch {
    return undefined;
  }
}

// Discard oversized frames until LF without retaining an unbounded line in memory.
export async function* frames(io: Io) {
  const data = new Uint8Array(64 * 1024);
  let size = 0;
  const decode = () => (size > data.length ? undefined : parse(data.subarray(0, size)));
  function* read(chunk: Uint8Array) {
    for (const byte of chunk) {
      if (byte === 10) {
        if (size) yield decode();
        size = 0;
      } else if (size <= data.length) data[size++] = byte;
    }
  }
  for await (const chunk of io.input ?? []) yield* read(chunk);
  if (size) yield decode();
}

async function invoke(io: Io, provider: Provider, params: unknown) {
  const input = call.safeParse(params);
  if (!input.success || !provider.tools.some((t) => t.name === input.data.name))
    return error(-32602, 'Unknown tool');
  const value = await provider.invoke(
    io,
    input.data.name.slice(provider.name.length + 1),
    input.data.arguments ?? {},
  );
  if (!value) return error(-32602, 'Invalid arguments');
  return {
    result: { content: content(value), isError: value.error != null },
  };
}
function ready(io: Io, provider: Provider, method: string, params: unknown) {
  if (method === 'tools/list') return { result: { tools: provider.tools } };
  if (method === 'tools/call') return invoke(io, provider, params);
  return error(-32601, 'Method not found');
}
function rpcHandler(io: Io, provider: Provider) {
  let state: 'new' | 'starting' | 'ready' = 'new';
  return async ({ method, params, id }: z.infer<typeof request>) => {
    if (id === undefined) {
      if (method === 'notifications/initialized' && state === 'starting') state = 'ready';
      return;
    }
    if (method === 'ping') return { result: {} };
    if (method === 'initialize' && state === 'new') {
      const input = init.safeParse(params);
      if (!input.success) return error(-32602, 'Invalid initialize request');
      const version = input.data.protocolVersion;
      state = 'starting';
      return {
        result: {
          protocolVersion: versions.includes(version) ? version : versions[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'ta-' + provider.name, version: '1.0.0' },
        },
      };
    }
    if (state !== 'ready') return error(-32600, 'Not initialized');
    return ready(io, provider, method, params);
  };
}
export async function mcp(io: Io, provider: Provider) {
  const handle = rpcHandler(io, provider);
  for await (const frame of frames(io)) {
    const input = request.safeParse(frame);
    const reply = input.success
      ? await handle(input.data)
      : error(frame === undefined ? -32700 : -32600, 'Invalid request');
    if (reply) io.print(JSON.stringify({ jsonrpc: '2.0', id: input.data?.id ?? null, ...reply }));
  }
  return 0;
}
