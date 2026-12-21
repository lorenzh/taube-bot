import type { ContainerLimits, ContainerName } from '@taube-bot/platform/launcher-contracts';
import type { ContainerCreateBody } from '@taube-bot/launcher/server-data';
import { createHash } from 'node:crypto';
import { nanoCpus } from './limits';
import { mountsFor } from './mounts';
import type { Placement } from './placement';
import {
  AGENT_ID_ENV,
  AGENT_IMAGE,
  AGENT_NETWORK,
  CLAUDE_TOKEN_ENV,
  LABELS,
  LOGIN_COMMAND,
  PIDS_LIMIT,
  SECURITY_OPTIONS,
  TIME_ZONE_ENV,
} from './template.constants';

export interface TemplateInput {
  readonly name: ContainerName;
  readonly placement: Placement;
  /** Already clamped to the upper bounds. */
  readonly limits: ContainerLimits;
  readonly claudeToken: string | undefined;
  readonly timezone: string;
  /** Host path of `DATA`. */
  readonly dataDir: string;
}

function environment({ placement, claudeToken, timezone }: TemplateInput): string[] {
  return [
    `${TIME_ZONE_ENV}=${timezone}`,
    ...(claudeToken === undefined ? [] : [`${CLAUDE_TOKEN_ENV}=${claudeToken}`]),
    ...('agentId' in placement ? [`${AGENT_ID_ENV}=${placement.agentId}`] : []),
  ];
}

/**
 * The create body of a container (spec §8.1): the local agent image, mounts only
 * from spec §3.2, network `agents`, memory equal to swap, `--init`, not
 * privileged, no added capabilities, no new privileges, a process limit, no
 * Docker socket, no published port.
 */
export function containerBody(input: TemplateInput): ContainerCreateBody {
  const { name, placement, limits, dataDir } = input;
  return {
    Image: AGENT_IMAGE,
    Hostname: name,
    Env: environment(input),
    Labels: { [LABELS.role]: placement.role, [LABELS.memoryBytes]: String(limits.memoryBytes) },
    ...('agentId' in placement ? {} : { Cmd: LOGIN_COMMAND }),
    HostConfig: {
      Mounts: mountsFor(placement, dataDir),
      NetworkMode: AGENT_NETWORK,
      Memory: limits.memoryBytes,
      MemorySwap: limits.memoryBytes,
      NanoCpus: nanoCpus(limits.cpus),
      Init: true,
      Privileged: false,
      CapAdd: [],
      SecurityOpt: SECURITY_OPTIONS,
      PidsLimit: PIDS_LIMIT,
    },
  };
}

/**
 * Hash of everything a container is created from: the image ID and the body,
 * which holds template, limits, Claude token and time zone. When it differs from
 * the label of the existing container, `ensure` recreates it (spec §3.3).
 */
export function configHash(body: ContainerCreateBody, imageId: string): string {
  return createHash('sha256').update(JSON.stringify({ imageId, body })).digest('hex');
}

export function withConfigHash(body: ContainerCreateBody, hash: string): ContainerCreateBody {
  return { ...body, Labels: { ...body.Labels, [LABELS.configHash]: hash } };
}
