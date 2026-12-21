import { createHash } from 'node:crypto';

export interface SetupHashInput {
  readonly script: string;
  readonly imageId: string;
  /** A new container lost what the script installed (spec §3.3), so it runs the script again. */
  readonly containerId: string;
}

/**
 * Hash of one setup script for one container (spec §3.4). The script runs when this differs
 * from the hash stored after its last exit 0.
 */
export function setupHash({ script, imageId, containerId }: SetupHashInput): string {
  // A JSON array keeps the fields apart: no two inputs give the same text.
  return createHash('sha256')
    .update(JSON.stringify([imageId, containerId, script]))
    .digest('hex');
}
