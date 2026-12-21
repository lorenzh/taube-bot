import { LAUNCHER_ERROR } from '@taube-bot/platform/launcher-contracts';
import { err } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import type { LauncherClientResult } from '../error-codes.constants';
import { readJson } from './parse-json';

/** `LauncherErrorBody` of the contracts as a schema, built from the catalog so no code is listed twice. */
const ErrorBody = z.object({ code: z.literal(Object.values(LAUNCHER_ERROR)) });

/** The failure an error status stands for: the launcher's code, or `invalid-response` for any other body. */
export async function failureOf(response: Response): Promise<LauncherClientResult<never>> {
  const body = await readJson(response, ErrorBody);
  return body.ok ? err(body.value.code) : body;
}
