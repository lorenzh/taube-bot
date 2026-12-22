import { AGENT_API_PATH } from '@taube-bot/agent-api/contracts';
import { MemoryTool, MemoryResult } from '@taube-bot/chat/contracts';
import * as z from 'zod';
import { createApiClient } from '../api-client';
import { WHO, type StreamCommand } from '../command';
import type { Io } from '../io';

const descriptions = {
  search: 'Search confirmed memories and your own session summaries. Empty query lists by recency.',
  get: 'Read a memory or session summary by search hit id (negative for summaries).',
  history: 'Compare past versions of an accessible memory.',
  propose:
    'Suggest a fact for owner approval. Cite your source message id. For edits or archive include the memory id and expected version.',
};
const tools = MemoryTool.options.map((option) => {
  const { action, ...fields } = option.shape;
  return {
    name: 'memory_' + action.value,
    description: descriptions[action.value],
    inputSchema: z.toJSONSchema(z.strictObject(fields), { io: 'input' }),
  };
});
const request = z.object({
  jsonrpc: z.literal('2.0'),
  method: z.string(),
  id: z.union([z.int(), z.string()]).optional(),
  params: z.unknown().optional(),
});
const args = z.record(z.string(), z.unknown());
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
async function* frames(io: Io) {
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

function validate(name: string, fields: unknown) {
  const input = args.safeParse(fields);
  if (!input.success || 'action' in input.data) return undefined;
  return MemoryTool.safeParse({ ...input.data, action: name }).data;
}
async function send(io: Io, body: MemoryTool) {
  const response = await createApiClient(io).call(
    { method: 'POST', path: AGENT_API_PATH.memory, body },
    MemoryResult,
  );
  return response.ok ? response.value : { error: response.failure.code };
}
async function invoke(io: Io, params: unknown) {
  const input = call.safeParse(params);
  if (!input.success || !tools.some((t) => t.name === input.data.name))
    return error(-32602, 'Unknown tool');
  const command = validate(input.data.name.slice('memory_'.length), input.data.arguments ?? {});
  if (!command) return error(-32602, 'Invalid arguments');
  const value = await send(io, command);
  return {
    result: {
      content: [{ type: 'text', text: JSON.stringify(value) }],
      isError: value.error !== null,
    },
  };
}
function ready(io: Io, method: string, params: unknown) {
  if (method === 'tools/list') return { result: { tools } };
  if (method === 'tools/call') return invoke(io, params);
  return error(-32601, 'Method not found');
}
function rpcHandler(io: Io) {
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
          serverInfo: { name: 'ta-memory', version: '1.0.0' },
        },
      };
    }
    if (state !== 'ready') return error(-32600, 'Not initialized');
    return ready(io, method, params);
  };
}
async function mcp(io: Io) {
  const handle = rpcHandler(io);
  for await (const frame of frames(io)) {
    const input = request.safeParse(frame);
    const reply = input.success
      ? await handle(input.data)
      : error(frame === undefined ? -32700 : -32600, 'Invalid request');
    if (reply) io.print(JSON.stringify({ jsonrpc: '2.0', id: input.data?.id ?? null, ...reply }));
  }
  return 0;
}
function usage(io: Io) {
  io.print(
    JSON.stringify({ code: 'usage', error: 'Expected one JSON object on stdin and no arguments' }),
  );
  return 2;
}
async function command(io: Io, name: string) {
  for await (const frame of frames(io)) {
    const input = validate(name, frame);
    if (!input) return usage(io);
    const value = await send(io, input);
    io.print(JSON.stringify(value));
    return value.error === null ? 0 : 1;
  }
  return usage(io);
}
export const memory: StreamCommand[] = [
  ...tools.map((t) => ({
    name: t.name.slice('memory_'.length),
    summary: t.description,
    outputNote: ['Read arguments as a single JSON object on stdin.', JSON.stringify(t.inputSchema)],
  })),
  {
    name: 'mcp',
    summary: 'Serve memory tools over MCP stdio.',
    outputNote: ['One JSON-RPC message per line.'],
  },
].map(({ name, ...info }) => ({
  ...info,
  kind: 'stream',
  path: ['memory', name],
  who: WHO.everyAgent,
  spec: { options: [], positionals: [] },
  async stream(rest, io) {
    if (rest.length) return usage(io);
    return name === 'mcp' ? mcp(io) : command(io, name);
  },
}));
