import { AGENT_API_PATH } from '@taube-bot/agent-api/contracts';
import { SkillsResult, SkillsTool } from '@taube-bot/agents/contracts/skills';
import * as z from 'zod';
import { createApiClient, type ApiClient } from '../api-client';
import { WHO, type Command, type OutcomeCommand } from '../command';
import type { Io } from '../io';
import { isSet, valueOf, type ArgumentSpec, type ParsedArguments } from '../options';
import { fail, usageError } from '../outcome';
import { args, mcp } from './mcp';

type Action = SkillsTool['action'];
const scopes = [
  { name: 'agent', value: 'SLUG', description: 'Target a specific agent (default self).' },
  { name: 'global', description: 'Target all agents.' },
];
const ref = { name: 'ref', value: 'SHA', description: 'Pin a full Git commit.' };
const scopedName = { positionals: ['NAME'], options: scopes };
const specs: Record<Action, ArgumentSpec> = {
  search: { positionals: ['QUERY'], options: [] },
  inspect: {
    positionals: ['SOURCE'],
    options: [
      ref,
      { name: 'name', value: 'NAME', description: 'Select a skill from the repository.' },
    ],
  },
  install: { positionals: ['SOURCE', 'NAME'], options: [...scopes, ref] },
  list: { positionals: [], options: scopes },
  status: {
    positionals: [],
    options: [{ name: 'id', value: 'ID', description: 'Filter by proposal ID.' }],
  },
  history: scopedName,
  update: scopedName,
  remove: scopedName,
  enable: scopedName,
  disable: scopedName,
};

const descriptions: Record<Action, string> = {
  search: 'Search public skills by topic. Never send private information.',
  inspect: 'Review untrusted files from owner/repo without executing them.',
  install: 'Propose installing a skill from owner/repo for owner approval.',
  list: 'List available skills.',
  status: 'Check skill proposal status.',
  history: 'List skill versions.',
  update: 'Propose updating a skill for owner approval.',
  remove: 'Propose removing a skill for owner approval.',
  enable: 'Propose enabling a skill for owner approval.',
  disable: 'Propose disabling a skill for owner approval.',
};
const tools = SkillsTool.options.map((option) => {
  const { action, ...fields } = option.shape;
  return {
    name: 'skills_' + action.value,
    description:
      descriptions[action.value] +
      ('scope' in fields
        ? ' Omit scope for self. Only Taube can target another agent slug or @global.'
        : ''),
    inputSchema: z.toJSONSchema(z.strictObject(fields), { io: 'input' }),
  };
});
function send(api: ApiClient, body: SkillsTool) {
  return api.call({ method: 'POST', path: AGENT_API_PATH.skills, body }, SkillsResult);
}
async function invoke(io: Io, action: string, fields: unknown) {
  const input = args.safeParse(fields);
  if (!input.success || 'action' in input.data) return undefined;
  const command = SkillsTool.safeParse({ ...input.data, action });
  if (!command.success) return undefined;
  const result = await send(createApiClient(io), command.data);
  return result.ok ? result.value : { error: result.failure.code };
}
function parse(action: Action, input: ParsedArguments) {
  const data: Record<string, unknown> = { action };
  specs[action].positionals.forEach((name, index) => {
    data[name.toLowerCase()] = input.positionals[index];
  });
  for (const name of ['name', 'ref']) if (isSet(input, name)) data[name] = valueOf(input, name);
  if (isSet(input, 'id')) data['id'] = Number(valueOf(input, 'id'));
  if (isSet(input, 'global') && isSet(input, 'agent')) return undefined;
  if (isSet(input, 'global')) data['scope'] = '@global';
  if (isSet(input, 'agent')) {
    if (valueOf(input, 'agent') === '@global') return undefined;
    data['scope'] = valueOf(input, 'agent');
  }
  return SkillsTool.safeParse(data).data;
}

function command(action: Action): OutcomeCommand {
  return {
    path: ['skills', action],
    summary: descriptions[action],
    who: WHO.everyAgent,
    spec: specs[action],
    async run(input, api) {
      const body = parse(action, input);
      if (!body) return usageError('Invalid skill arguments or conflicting scope options');
      const result = await send(api, body);
      return result.ok && result.value.error
        ? fail(result.value.error, result.value.error)
        : result;
    },
  };
}

export const skills: Command[] = [
  ...SkillsTool.options.map((option) => command(option.shape.action.value)),
  {
    kind: 'stream',
    path: ['skills', 'mcp'],
    summary: 'Serve skill tools over MCP stdio.',
    who: WHO.everyAgent,
    spec: { options: [], positionals: [] },
    outputNote: ['One JSON-RPC message per line.'],
    async stream(rest, io) {
      if (rest.length) return 2;
      return mcp(io, { name: 'skills', tools, invoke });
    },
  },
];
