import {
  AgentId,
  err,
  parseInput,
  SHARED_ERROR,
  VaultEntryId,
  type Result,
} from '@taube-bot/shared/contracts';
import {
  SetValuesInput,
  UserCreateEntryInput,
  UserUpdateEntryInput,
  VAULT_ERROR,
  type VaultEntry,
} from '@taube-bot/vault/contracts';
import type { VaultUserCommands } from '@taube-bot/vault/server-domain';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type * as z from 'zod';
import { errorResponse, tooLarge, type VaultApiErrorCode } from './error-status';

/** Where the app API mounts the routes. */
export const VAULT_API_PATH = '/api/vault';

const CREATED = 201;
const NO_CONTENT = 204;
/**
 * Bodies above this are refused whole: 16 values of 64 KiB each, with room for JSON escapes
 * that make one character up to six bytes.
 */
export const VAULT_BODY_MAX_BYTES = 8 * 1024 * 1024;

export interface VaultRoutesOptions {
  readonly vault: VaultUserCommands;
  /** Session check in front of every route: only the user changes the vault (spec §1.1). */
  readonly guard: MiddlewareHandler;
}

type Answer = Result<VaultEntry, VaultApiErrorCode>;

/** Parses the JSON body against a schema; a body that is not JSON is invalid input. */
async function readBody<Schema extends z.ZodType>(
  c: Context,
  schema: Schema,
): Promise<Result<z.output<Schema>, typeof SHARED_ERROR.invalidInput>> {
  try {
    return parseInput(schema, await c.req.json());
  } catch {
    return err(SHARED_ERROR.invalidInput);
  }
}

const entryId = (c: Context) => VaultEntryId.parse(c.req.param('id'));

function answer(c: Context, result: Answer, status?: typeof CREATED): Response {
  return result.ok ? c.json<VaultEntry>(result.value, status) : errorResponse(c, result.code);
}

function addEntryRoutes(routes: Hono, vault: VaultUserCommands): void {
  routes.get('/', (c) => c.json<VaultEntry[]>(vault.list()));
  routes.get('/:id', (c) => answer(c, vault.get(entryId(c))));
  routes.post('/', async (c) => {
    const input = await readBody(c, UserCreateEntryInput);
    return answer(c, input.ok ? vault.create(input.value) : input, CREATED);
  });
  routes.patch('/:id', async (c) => {
    const input = await readBody(c, UserUpdateEntryInput);
    return answer(c, input.ok ? vault.update(entryId(c), input.value) : input);
  });
  routes.post('/:id/reject', (c) => answer(c, vault.reject(entryId(c))));
  routes.delete('/:id', (c) => {
    const deleted = vault.delete(entryId(c));
    return deleted.ok ? c.body(null, NO_CONTENT) : errorResponse(c, deleted.code);
  });
}

function addValueAndAssignmentRoutes(routes: Hono, vault: VaultUserCommands): void {
  // Write only: no route returns a value, and the answer is the entry without values.
  routes.put('/:id/values', async (c) => {
    const input = await readBody(c, SetValuesInput);
    return answer(c, input.ok ? vault.setValues(entryId(c), input.value) : input);
  });
  const agentId = (c: Context) => AgentId.parse(c.req.param('agentId'));
  routes.put('/:id/assignments/:agentId', (c) => answer(c, vault.assign(entryId(c), agentId(c))));
  routes.delete('/:id/assignments/:agentId', (c) =>
    answer(c, vault.revoke(entryId(c), agentId(c))),
  );
}

/**
 * `/api/vault` for the app (spec §5.2, §11.3): entries, values, rejections and assignments.
 * No route reads a secret value back (spec §5.1 rule 4). The agent API never mounts these.
 */
export function createVaultRoutes({ vault, guard }: VaultRoutesOptions): Hono {
  const routes = new Hono();
  routes.use(guard);
  routes.use(async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'no-store');
  });
  routes.use(bodyLimit({ maxSize: VAULT_BODY_MAX_BYTES, onError: tooLarge }));
  addEntryRoutes(routes, vault);
  addValueAndAssignmentRoutes(routes, vault);
  return routes;
}

/** Stands in for the routes while `vault.key` is missing: every call is `vault.key-missing`. */
export function createVaultUnavailableRoutes(guard: MiddlewareHandler): Hono {
  const routes = new Hono();
  routes.use(guard);
  routes.all('*', (c) => errorResponse(c, VAULT_ERROR.keyMissing));
  return routes;
}
