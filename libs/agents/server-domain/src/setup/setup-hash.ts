import { createHash } from 'node:crypto';

export interface SetupHashInput {
  /** SHA-256 of the script, or a fixed marker when the agent put no regular file there. */
  readonly scriptDigest: string;
  readonly imageId: string;
  /** A new container lost what the script installed (spec §3.3), so it runs the script again. */
  readonly containerId: string;
}

/**
 * Hash of one setup script for one container (spec §3.4). The script runs when this differs
 * from the hash stored after its last exit 0.
 */
export function setupHash({ scriptDigest, imageId, containerId }: SetupHashInput): string {
  // A JSON array keeps the fields apart: no two inputs give the same text.
  return sha256(JSON.stringify([imageId, containerId, scriptDigest]));
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
