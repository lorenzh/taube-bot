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
import { removeNow } from './lifecycle';
import { checkMounts, inspectManaged } from './managed';

interface Planned {
  readonly body: ContainerCreateBody;
  readonly hash: string;
}

/** Builds the create body from the template and hashes it with the image ID. */
async function plan(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<Planned>> {
  const { docker, dataDir } = context;
  const placement = placementFor(name, request.role);
  if (!placement.ok) return placement;
  const mounts = await checkMounts(context, name, placement.value);
  if (!mounts.ok) return mounts;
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
  const removed = await removeNow(context, name);
  return removed.ok ? create(context, name, planned, 'recreated') : removed;
}

async function ensureNow(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<EnsureResponse>> {
  const planned = await plan(context, name, request);
  if (!planned.ok) return planned;
  const existing = await inspectManaged(context, name);
  if (!existing.ok) {
    return existing.code === LAUNCHER_ERROR.containerNotFound
      ? create(context, name, planned.value, 'created')
      : existing;
  }
  const { Id, Config, State } = existing.value.container;
  if (Config.Labels[LABELS.configHash] === planned.value.hash) {
    return ok({ action: 'unchanged', containerId: Id });
  }
  return State.Running
    ? err(LAUNCHER_ERROR.containerRunning)
    : replace(context, name, planned.value);
}

async function recreateNow(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<EnsureResponse>> {
  const planned = await plan(context, name, request);
  if (!planned.ok) return planned;
  const existing = await inspectManaged(context, name);
  if (existing.ok) return replace(context, name, planned.value);
  return existing.code === LAUNCHER_ERROR.containerNotFound
    ? create(context, name, planned.value, 'created')
    : existing;
}

/**
 * Creates the container when it is missing, recreates it when its config hash
 * differs (spec §3.3), and leaves it otherwise. An outdated container that runs
 * is refused: the server stops it first, once no sub-agent runs.
 */
export function ensure(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<EnsureResponse>> {
  return context.serializeContainer(name, () => ensureNow(context, name, request));
}

/** Removes the container, running or not, and creates it from the template. */
export function recreate(
  context: LauncherContext,
  name: ContainerName,
  request: EnsureRequest,
): Promise<LauncherResult<EnsureResponse>> {
  return context.serializeContainer(name, () => recreateNow(context, name, request));
}
