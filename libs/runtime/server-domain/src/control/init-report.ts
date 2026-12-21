import * as z from 'zod';
import { PHASES_PATH } from './control.constants';

/**
 * Waits until the start script wrote `init-done`, then prints every phase line (spec §2.2).
 * The tmpfs is empty at each container start, so old lines never count.
 */
export const WAIT_FOR_INIT_ARGV = [
  'sh',
  '-c',
  `until grep -qs '"phase":"init-done"' ${PHASES_PATH}; do sleep 0.2; done; cat ${PHASES_PATH}`,
] as const;

const NullableText = z.string().nullable().catch(null);

const SharedFilesLine = z.object({
  phase: z.literal('shared-files'),
  codexConfigSha256: NullableText,
  codexAgentsTarget: NullableText,
});

const InitDoneLine = z.object({ phase: z.literal('init-done'), taubeVersion: NullableText });

/** What the start script reports (spec §3.3, §10.3). */
export interface InitReport {
  /** SHA-256 of `~/.codex/config.toml` and the target of `~/.codex/AGENTS.md`, `null` if none. */
  readonly sharedFiles: {
    readonly codexConfigSha256: string | null;
    readonly codexAgentsTarget: string | null;
  } | null;
  readonly taubeVersion: string | null;
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

/**
 * Reads the phase lines; `undefined` without `init-done`. The agent is root in its container
 * and may write any line there, so each line is checked and bad ones are skipped.
 */
export function parseInitReport(lines: readonly string[]): InitReport | undefined {
  const values = lines.map(parseLine);
  const done = values.map((value) => InitDoneLine.safeParse(value)).find(({ success }) => success);
  if (done?.data === undefined) return undefined;
  const shared = values
    .map((value) => SharedFilesLine.safeParse(value))
    .find(({ success }) => success)?.data;
  return {
    sharedFiles:
      shared === undefined
        ? null
        : {
            codexConfigSha256: shared.codexConfigSha256,
            codexAgentsTarget: shared.codexAgentsTarget,
          },
    taubeVersion: done.data.taubeVersion,
  };
}
