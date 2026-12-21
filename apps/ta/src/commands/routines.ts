import type { ParsedArguments } from '../options';
import { AGENT_API_PATH } from '@taube-bot/agent-api/contracts';
import { RoutineCommand, RoutineAnswer } from '@taube-bot/routines/contracts';
import { WHO, type Command } from '../command';
import { usageError } from '../outcome';
const fields = ['name', 'schedule', 'prompt', 'notify', 'catchUp', 'enabled'];
const actions = ['add', 'list', 'update', 'pause', 'remove'];
export const routines: Command[] = actions.map((action) => {
  const edit = action === 'add' || action === 'update';
  const hasId = action !== 'add' && action !== 'list';
  return {
    path: ['routines', action],
    who: WHO.everyAgent,
    summary: action + ' this agent’s routines. Use five cron fields in server time.',
    spec: {
      positionals: hasId ? ['ID'] : [],
      options: edit
        ? fields.map((name) => ({
            name,
            value: name.toUpperCase(),
            description: 'Routine ' + name,
          }))
        : [],
    },
    async run({ positionals, options }, api) {
      const input = fieldsOf(options);
      const command = RoutineCommand.safeParse({
        action,
        ...(hasId ? { id: positionals[0] } : {}),
        ...(edit ? { input } : {}),
      });
      if (!command.success)
        return usageError('Invalid routine. Provide a name, schedule and prompt when adding.');
      const result = await api.call(
        { method: 'POST', path: AGENT_API_PATH.routines, body: command.data },
        RoutineAnswer,
      );
      return result.ok && result.value.error
        ? usageError('Routine rejected: ' + result.value.error)
        : result;
    },
  };
});

function fieldsOf(options: ParsedArguments['options']) {
  return Object.fromEntries(
    [...options].map(([key, [value]]) => [
      key,
      key === 'enabled' && value === 'true'
        ? true
        : key === 'enabled' && value === 'false'
          ? false
          : value,
    ]),
  );
}
