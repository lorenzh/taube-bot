import { err, ok } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import { TAUBE_ERROR } from '../error-codes.constants';
import type { TaubeBackend } from '../taube.constants';
import { parseWith, type ParseResult } from './json';

const Advertised = z.array(z.string()).nullable();

const SurfacesOutput = z.looseObject({
  targets: z.array(
    z.looseObject({
      id: z.string(),
      modelIds: Advertised,
      effortIds: Advertised,
      modeIds: Advertised,
      modelError: z.string().optional(),
    }),
  ),
});

/** What a backend advertises, from `taube surfaces <backend> --models` (spec §10.2). Null: not advertised. */
export interface BackendSurface {
  readonly modelIds: readonly string[] | null;
  readonly effortIds: readonly string[] | null;
  readonly modeIds: readonly string[] | null;
  /** Why the probe found no models, for example a missing login. */
  readonly modelError: string | null;
}

export function parseSurface(stdout: string, backend: TaubeBackend): ParseResult<BackendSurface> {
  const parsed = parseWith(stdout, SurfacesOutput);
  if (!parsed.ok) return parsed;
  const target = parsed.value.targets.find(({ id }) => id === backend);
  if (target === undefined) return err(TAUBE_ERROR.invalidOutput);
  return ok({
    modelIds: target.modelIds,
    effortIds: target.effortIds,
    modeIds: target.modeIds,
    modelError: target.modelError ?? null,
  });
}
