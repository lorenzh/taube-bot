import { args, frames, mcp } from './mcp';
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
async function invoke(io: Io, action: string, fields: unknown) {
  const input = validate(action, fields);
  return input ? send(io, input) : undefined;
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
    return name === 'mcp' ? mcp(io, { name: 'memory', tools, invoke }) : command(io, name);
  },
}));
