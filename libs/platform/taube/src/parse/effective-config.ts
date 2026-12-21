import { ok } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { parseWith, type ParseResult } from './json';

const EffectiveConfigSchema = z.looseObject({
  target: z.string(),
  values: z.looseObject({
    permissionMode: z.string(),
    allow: z.array(z.string()),
    sessionMode: z.string().nullable(),
  }),
});

/** What a dispatch to a backend resolves to: `taube config list --effective --target <backend>`. */
export interface EffectiveConfig {
  readonly permissionMode: string;
  readonly allow: readonly string[];
  readonly sessionMode: string | null;
}

export function parseEffectiveConfig(stdout: string): ParseResult<EffectiveConfig> {
  const parsed = parseWith(stdout, EffectiveConfigSchema);
  if (!parsed.ok) return parsed;
  const { permissionMode, allow, sessionMode } = parsed.value.values;
  return ok({ permissionMode, allow, sessionMode });
}
