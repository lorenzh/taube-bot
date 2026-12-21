import { defineConfig } from 'drizzle-kit';

// Collects the Drizzle schemas of all domains (spec §10.4): every `*.schema.ts` file below
// `libs/<domain>/server-data/src` and the platform's own tables. `bun run db:generate`
// writes the SQL migrations to `migrations/`; see docs/development/README.md.
export default defineConfig({
  dialect: 'sqlite',
  schema: ['./libs/*/server-data/src/**/*.schema.ts', './libs/platform/db/src/schema/*.schema.ts'],
  out: './migrations',
});
