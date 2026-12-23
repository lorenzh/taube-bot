import { WHO, type Command } from '../command';
import { computerTools, runComputerTool } from '../computer/tools';
import { requireComputer } from '../desktop/policy';
import { mcp } from './mcp';

function settings() {
  try {
    return requireComputer();
  } catch {
    return undefined;
  }
}

export const computerCommand: Command = {
  kind: 'stream',
  path: ['computer', 'mcp'],
  summary: 'Serve tools for the container XFCE desktop over MCP stdio.',
  who: WHO.everyAgent,
  spec: { options: [], positionals: [] },
  outputNote: ['One JSON-RPC message per line.'],
  async stream(rest, io) {
    if (rest.length) return 2;
    return mcp(io, {
      name: 'computer',
      tools: computerTools(!!settings()),
      invoke: (_io, action, fields) => runComputerTool(action, fields, settings()),
    });
  },
};
