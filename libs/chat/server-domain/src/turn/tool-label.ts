import { sensitive } from '../context/provider';
import type { ToolEvent } from '@losoft/taube/contract';

// Titles may contain a full shell command, credentials, or even a file's contents.
// Show only known commands and operations. Never pass arbitrary arguments through.
const commands = new Set([
  'bun',
  'cargo',
  'cat',
  'cd',
  'cp',
  'curl',
  'docker',
  'echo',
  'find',
  'git',
  'go',
  'grep',
  'head',
  'ls',
  'mkdir',
  'mv',
  'node',
  'npm',
  'pnpm',
  'pwd',
  'python',
  'python3',
  'rg',
  'rm',
  'sed',
  'tail',
  'ta',
  'taube',
  'touch',
  'wc',
  'which',
  'yarn',
]);
const operations = new Set([
  'add',
  'branch',
  'build',
  'check',
  'checkout',
  'clone',
  'commit',
  'diff',
  'fetch',
  'install',
  'lint',
  'log',
  'pull',
  'push',
  'run',
  'show',
  'status',
  'test',
  'typecheck',
  'version',
]);

function commandLabel(title: string) {
  const [name, operation, task] = title
    .trim()
    .replace(/^(?:Run |Ran |Bash\(|(?:\/bin\/)?(?:ba)?sh -[lc]+ ['"]?)/iu, '')
    .split(/\s+/u, 3);
  if (!name || !commands.has(name)) return 'execute';
  if (!operation || !operations.has(operation)) return name;
  return operation === 'run' && task && operations.has(task)
    ? [name, operation, task].join(' ')
    : [name, operation].join(' ');
}

export function toolLabel(event: ToolEvent): string {
  if (event.kind === 'execute') return commandLabel(event.title);
  if (
    sensitive(event.title) ||
    /vault|credentials?|cookie|passw|token|secret|api[_-]?key|\.env|\.ssh|authorization/iu.test(
      event.title,
    )
  )
    return event.kind;
  return event.title;
}
