// `taube-bot-admin`, compiled beside the server: `docker exec taube-bot-server taube-bot-admin setup-token`.
import { systemClock } from '@taube-bot/platform/server-kit';
import { runAdminCommand } from './admin-command';

process.exit(
  runAdminCommand(process.argv.slice(2), {
    env: process.env,
    clock: systemClock,
    write: (line) => console.log(line),
  }),
);
