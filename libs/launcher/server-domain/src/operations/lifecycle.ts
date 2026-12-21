import {
  CONTAINER_STATES,
  ContainerName,
  LAUNCHER_ERROR,
  Role,
  type ContainerStatus,
  type HostInfo,
} from '@taube-bot/platform/launcher-contracts';
import type { DockerContainerSummary } from '@taube-bot/launcher/server-data';
import { err, ok } from '@taube-bot/shared/contracts';
import { agentBudget, fitsBudget, isAgentRole } from '../template/limits';
import { LABELS } from '../template/template.constants';
import { fromDocker, type LauncherContext, type LauncherResult } from './context';
import { checkMounts, inspectManaged } from './managed';

const NOT_FOUND = { 'not-found': LAUNCHER_ERROR.containerNotFound } as const;

export async function host({ docker }: LauncherContext): Promise<LauncherResult<HostInfo>> {
  const info = fromDocker(await docker.info());
  if (!info.ok) return info;
  const { MemTotal, NCPU } = info.value;
  return ok({ memTotalBytes: MemTotal, agentBudgetBytes: agentBudget(MemTotal), cpus: NCPU });
}

/** A Docker summary as a status, or undefined for a container the launcher does not manage. */
function toStatus({
  Id,
  Names,
  State,
  Labels,
}: DockerContainerSummary): ContainerStatus | undefined {
  const name = ContainerName.safeParse(Names[0]?.replace(/^\//, ''));
  const role = Role.safeParse(Labels[LABELS.role]);
  const state = CONTAINER_STATES.find((known) => known === State);
  if (!name.success || !role.success || state === undefined) return undefined;
  const memoryBytes = Number(Labels[LABELS.memoryBytes] ?? 0);
  return { name: name.data, role: role.data, state, containerId: Id, memoryBytes };
}

/** Every `agent-*` and `login-*` container with its state (spec §2.4). */
export async function status({
  docker,
}: LauncherContext): Promise<LauncherResult<ContainerStatus[]>> {
  const listed = fromDocker(await docker.listContainers(LABELS.role));
  if (!listed.ok) return listed;
  return ok(listed.value.flatMap((summary) => toStatus(summary) ?? []));
}

/** Memory of the agent containers that run now, except `name`. */
async function runningAgentMemory(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<number[]>> {
  const containers = await status(context);
  if (!containers.ok) return containers;
  return ok(
    containers.value
      .filter(
        (other) => other.state === 'running' && isAgentRole(other.role) && other.name !== name,
      )
      .map((other) => other.memoryBytes),
  );
}

/** Spec §8.4: an agent container starts only when its limit fits the budget next to the running ones. */
async function checkBudget(
  context: LauncherContext,
  name: ContainerName,
  memoryBytes: number,
): Promise<LauncherResult<undefined>> {
  const [running, info] = await Promise.all([runningAgentMemory(context, name), host(context)]);
  if (!running.ok) return running;
  if (!info.ok) return info;
  return fitsBudget(memoryBytes, running.value, info.value.memTotalBytes)
    ? ok(undefined)
    : err(LAUNCHER_ERROR.budgetExceeded);
}

async function startNow(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  const managed = await inspectManaged(context, name);
  if (!managed.ok) return managed;
  const { container, placement } = managed.value;
  if (container.State.Running) return ok(undefined);
  // Docker resolves bind sources again at every start.
  const mounts = await checkMounts(context, name, placement);
  if (!mounts.ok) return mounts;
  if (isAgentRole(placement.role)) {
    const memoryBytes = Number(container.Config.Labels[LABELS.memoryBytes] ?? 0);
    const fits = await checkBudget(context, name, memoryBytes);
    if (!fits.ok) return fits;
  }
  const started = fromDocker(await context.docker.startContainer(name), NOT_FOUND);
  if (started.ok) context.logger.info('container started', { container: name });
  return started;
}

export function start(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  return context.serializeContainer(name, () =>
    context.serializeStarts(() => startNow(context, name)),
  );
}

async function stopNow(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  const managed = await inspectManaged(context, name);
  if (!managed.ok) return managed;
  const stopped = fromDocker(await context.docker.stopContainer(name), NOT_FOUND);
  if (stopped.ok) context.logger.info('container stopped', { container: name });
  return stopped;
}

export function stop(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  return context.serializeContainer(name, () => stopNow(context, name));
}

/** Removes a container, running or not; a missing one counts as removed. */
export async function removeNow(
  { docker, logger }: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  const removed = await docker.removeContainer(name);
  if (!removed.ok && removed.code !== 'not-found') return err(LAUNCHER_ERROR.dockerFailed);
  logger.info('container removed', { container: name });
  return ok(undefined);
}

async function removeManaged(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  const managed = await inspectManaged(context, name);
  if (managed.ok) return removeNow(context, name);
  return managed.code === LAUNCHER_ERROR.containerNotFound ? ok(undefined) : managed;
}

export function removeContainer(
  context: LauncherContext,
  name: ContainerName,
): Promise<LauncherResult<undefined>> {
  return context.serializeContainer(name, () => removeManaged(context, name));
}
