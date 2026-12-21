import {
  LAUNCHER_ERROR,
  type ContainerName,
  type EnsureRequest,
  type EnsureResponse,
} from '@taube-bot/platform/launcher-contracts';
import type { ContainerCreateBody } from '@taube-bot/launcher/server-data';
import { err, ok } from '@taube-bot/shared/contracts';
import { configHash, containerBody, withConfigHash } from '../template/container-template';
import { clampLimits } from '../template/limits';
import { placementFor } from '../template/placement';
import { AGENT_IMAGE, LABELS } from '../template/template.constants';
import { fromDocker, type LauncherContext, type LauncherResult } from './context';
import { removeContainer } from './lifecycle';

interface Planned {
  readonly body: ContainerCreateBody;
  readonly hash: string;
}

/** Builds the create body from the template and hashes it with the image ID. */
async function plan(
  { docker, dataDir }: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<Planned>> {
  const placement = placementFor(name, request.role);
  if (!placement.ok) return placement;
  const info = fromDocker(await docker.info());
  if (!info.ok) return info;
  const imageId = fromDocker(await docker.imageId(AGENT_IMAGE), {
    'not-found': LAUNCHER_ERROR.imageMissing,
  });
  if (!imageId.ok) return imageId;
  const host = { memTotalBytes: info.value.MemTotal, cpus: info.value.NCPU };
  const body = containerBody({
    name,
    placement: placement.value,
    limits: clampLimits(request.role, request.limits, host),
    claudeToken: request.claudeToken,
    timezone: request.timezone,
    dataDir,
  });
  return ok({ body, hash: configHash(body, imageId.value) });
}

async function create(
  context: LauncherContext,
  name: ContainerName,
  { body, hash }: Planned,
  action: EnsureResponse['action'],
): Promise<LauncherResult<EnsureResponse>> {
  const created = fromDocker(
    await context.docker.createContainer(name, withConfigHash(body, hash)),
  );
  if (!created.ok) return created;
  context.logger.info('container created', { container: name, action });
  return ok({ action, containerId: created.value });
}

async function replace(
  context: LauncherContext,
  name: ContainerName,
  planned: Planned,
): Promise<LauncherResult<EnsureResponse>> {
  const removed = await removeContainer(context, name);
  return removed.ok ? create(context, name, planned, 'recreated') : removed;
}

/**
 * Creates the container when it is missing, recreates it when its config hash
 * differs (spec §3.3), and leaves it otherwise. An outdated container that runs
 * is refused: the server stops it first, once no sub-agent runs.
 */
export async function ensure(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<EnsureResponse>> {
  const planned = await plan(context, name, request);
  if (!planned.ok) return planned;
  const existing = await context.docker.inspectContainer(name);
  if (!existing.ok) {
    return existing.code === 'not-found'
      ? create(context, name, planned.value, 'created')
      : err(LAUNCHER_ERROR.dockerFailed);
  }
  const { Id, Config, State } = existing.value;
  if (Config.Labels[LABELS.configHash] === planned.value.hash) {
    return ok({ action: 'unchanged', containerId: Id });
  }
  return State.Running
    ? err(LAUNCHER_ERROR.containerRunning)
    : replace(context, name, planned.value);
}

/** Removes the container, running or not, and creates it from the template. */
export async function recreate(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<EnsureResponse>> {
  const planned = await plan(context, name, request);
  return planned.ok ? replace(context, name, planned.value) : planned;
}
