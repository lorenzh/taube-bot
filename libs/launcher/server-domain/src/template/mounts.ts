import type { DockerMount } from '@taube-bot/launcher/server-data';
import { assertNever } from '@taube-bot/shared/util';
import { join } from 'node:path';
import type { Placement } from './placement';
import { RUN_DIR, RUN_DIR_MODE, RUN_DIR_SIZE_BYTES } from './template.constants';

const bind = (Source: string, Target: string, ReadOnly: boolean): DockerMount => ({
  Type: 'bind',
  Source,
  Target,
  ReadOnly,
});

const RUN_DIR_MOUNT: DockerMount = {
  Type: 'tmpfs',
  Target: RUN_DIR,
  TmpfsOptions: { SizeBytes: RUN_DIR_SIZE_BYTES, Mode: RUN_DIR_MODE },
};

/** `DATA/cred/<backend>` at `~/.<backend>`, shared by every agent (spec §3.2, L1). */
const credentials = (dataDir: string, backend: 'codex' | 'grok'): DockerMount =>
  bind(join(dataDir, 'cred', backend), `/root/.${backend}`, false);

function agentMounts(dataDir: string, agentId: string): DockerMount[] {
  return [
    bind(join(dataDir, 'workspaces', agentId), '/workspace', false),
    bind(join(dataDir, 'homes', agentId), '/root', false),
    bind(join(dataDir, 'skills', agentId), '/opt/taube-skills', true),
    bind(join(dataDir, 'global'), '/root/.agents', true),
    credentials(dataDir, 'codex'),
    credentials(dataDir, 'grok'),
    RUN_DIR_MOUNT,
  ];
}

/**
 * The fixed mount set of a role, from the table of spec §3.2. `dataDir` is the
 * host path of `DATA`; Docker resolves bind sources on the host.
 */
export function mountsFor(placement: Placement, dataDir: string): DockerMount[] {
  switch (placement.role) {
    case 'taube':
      return [
        ...agentMounts(dataDir, placement.agentId),
        bind(join(dataDir, 'workspaces'), '/agents', true),
      ];
    case 'agent':
      return agentMounts(dataDir, placement.agentId);
    case 'login-codex':
      return [credentials(dataDir, 'codex')];
    case 'login-grok':
      return [credentials(dataDir, 'grok')];
    case 'login-claude':
      // `claude setup-token` prints the token; the server stores it, nothing on disk.
      return [];
    default:
      return assertNever(placement);
  }
}
