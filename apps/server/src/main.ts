import { createApp } from './app';
import { readPort } from './config';

const server = Bun.serve({
  port: readPort(process.env),
  fetch: createApp().fetch,
});

console.log(`taube-bot server listening on ${server.url.href}`);
