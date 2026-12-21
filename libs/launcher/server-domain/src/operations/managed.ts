import { LAUNCHER_ERROR, Role, type ContainerName } from '@taube-bot/platform/launcher-contracts';
import type { DockerContainer } from '@taube-bot/launcher/server-data';
import { err, ok } from '@taube-bot/shared/contracts';
import { checkBindSources } from '../template/bind-sources';
import { mountsFor } from '../template/mounts';
import { placementFor, type Placement } from '../template/placement';
import { LABELS } from '../template/template.constants';
import { fromDocker, type LauncherContext, type LauncherResult } from './context';

export interface Managed {
  readonly container: DockerContainer;
  readonly placement: Placement;
}

/**
 * A container that the launcher created for this name: its role label exists
 * and fits the name (spec §8.1). Another container that only carries a name
 * such as `agent-x` is forbidden, so the launcher never stops, removes or execs
 * into it.
 */
export async function inspectManaged(
  { docker }: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<Managed>> {
  const inspected = fromDocker(await docker.inspectContainer(name), {
    'not-found': LAUNCHER_ERROR.containerNotFound,
  });
  if (!inspected.ok) return inspected;
  const role = Role.safeParse(inspected.value.Config.Labels[LABELS.role]);
  const placement = role.success ? placementFor(name, role.data) : undefined;
  return placement?.ok === true
    ? ok({ container: inspected.value, placement: placement.value })
    : err(LAUNCHER_ERROR.forbiddenContainer);
}

/** Checks the bind sources of the placement below DATA and logs a refusal (spec §8.5). */
export async function checkMounts(
  context: LauncherContext,
  name: ContainerName,
  placement: Placement,
): Promise<LauncherResult<undefined>> {
  const sources = mountsFor(placement, context.dataDir).flatMap((mount) =>
    mount.Type === 'bind' ? [mount.Source] : [],
  );
  const checked = await checkBindSources(context.dataDir, sources);
  if (!checked.ok) context.logger.warn('mount refused', { container: name, code: checked.code });
  return checked;
}
