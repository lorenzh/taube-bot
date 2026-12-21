import {
  ContainerName,
  ExecId,
  LAUNCHER_ERROR,
  type LauncherErrorCode,
} from '@taube-bot/platform/launcher-contracts';
import { err, ok, type Result } from '@taube-bot/shared/contracts';
import type { Context } from 'hono';
import type * as z from 'zod';

/** The `:name` parameter; any name but `agent-<id>` and `login-<backend>` is forbidden (spec §8.1). */
export function containerParam(c: Context): Result<ContainerName, LauncherErrorCode> {
  const parsed = ContainerName.safeParse(c.req.param('name'));
  return parsed.success ? ok(parsed.data) : err(LAUNCHER_ERROR.forbiddenContainer);
}

export function execIdParam(c: Context): Result<ExecId, LauncherErrorCode> {
  const parsed = ExecId.safeParse(c.req.param('execId'));
  return parsed.success ? ok(parsed.data) : err(LAUNCHER_ERROR.invalidRequest);
}

function parseJson(text: string): unknown {
  try {
    return text === '' ? {} : JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The JSON body checked with a strict schema; unknown fields make it invalid. No body reads as `{}`. */
export async function body<Schema extends z.ZodType>(
  c: Context,
  schema: Schema,
): Promise<Result<z.output<Schema>, LauncherErrorCode>> {
  const parsed = schema.safeParse(parseJson(await c.req.text()));
  return parsed.success ? ok(parsed.data) : err(LAUNCHER_ERROR.invalidRequest);
}
