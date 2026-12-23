// `ta browser mcp` inside the container, driven over stdio as an agent backend would.

type Values = Record<string, unknown>;

interface ToolAnswer {
  readonly isError: boolean;
  readonly value: Record<string, unknown>;
  readonly image?: string | undefined;
}

interface RpcAnswer {
  id: number;
  result?: { isError: boolean; content: { type: string; text?: string; data?: string }[] };
}

const findAnswer = (text: string) =>
  text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RpcAnswer)
    .find((message) => message.id === 2);

export async function callTool(
  container: string,
  tool: string,
  args: object,
  kind: 'browser' | 'computer' = 'browser',
): Promise<ToolAnswer> {
  const messages = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: `${kind}_${tool}`, arguments: args },
    },
  ];
  const child = Bun.spawn(['docker', 'exec', '-i', container, '/usr/local/bin/ta', kind, 'mcp'], {
    stdin: new Blob([messages.map((message) => JSON.stringify(message)).join('\n') + '\n']),
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const text = await new Response(child.stdout).text();
  await child.exited;
  const answer = findAnswer(text);
  if (!answer?.result) throw new Error(`no tool answer: ${kind}_${tool}`);
  const content = answer.result.content;
  return {
    isError: answer.result.isError,
    value: JSON.parse(content.find((item) => item.type === 'text')?.text ?? '{}') as Values,
    image: content.find((item) => item.type === 'image')?.data,
  };
}

export const callBrowserTool = (container: string, tool: string, args: object) =>
  callTool(container, tool, args);
export const callComputerTool = (container: string, tool: string, args: object) =>
  callTool(container, tool, args, 'computer');
