// Tables the platform itself needs go into this folder. There are none yet. drizzle-kit
// fails when its schema glob finds no file, so this file keeps `bun run db:generate`
// working until the first domain adds a `*.schema.ts` file; then it can go.
export {};
