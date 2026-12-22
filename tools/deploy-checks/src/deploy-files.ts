// Reads docker-compose.yml and the Dockerfiles of images/ for the static deploy checks.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const WORKSPACE_ROOT = join(import.meta.dir, '../../..');

const read = (path: string) => readFileSync(join(WORKSPACE_ROOT, path), 'utf8');

/** A bind mount in long or short syntax, normalized. */
export interface Mount {
  readonly source: string;
  readonly target: string;
  readonly readOnly: boolean;
}

/** The parts of a Compose service the checks read. */
export interface ComposeService {
  readonly image?: string;
  readonly build?: unknown;
  readonly user?: string;
  readonly privileged?: boolean;
  readonly network_mode?: string;
  readonly ports?: readonly unknown[];
  readonly cap_add?: readonly string[];
  readonly cap_drop?: readonly string[];
  readonly security_opt?: readonly string[];
  readonly environment?: Readonly<Record<string, string>>;
  readonly volumes?: readonly (string | Record<string, unknown>)[];
  readonly secrets?: readonly string[];
  readonly networks?: readonly string[];
  readonly healthcheck?: { readonly test?: readonly string[] };
  readonly restart?: string;
  readonly profiles?: readonly string[];
  readonly pull_policy?: string;
}

export interface ComposeNetwork {
  readonly name?: string;
  readonly internal?: boolean;
  readonly ipam?: { readonly config?: readonly { readonly subnet?: string }[] };
}

export interface ComposeFile {
  readonly services: Readonly<Record<string, ComposeService>>;
  readonly networks: Readonly<Record<string, ComposeNetwork>>;
  readonly secrets: Readonly<Record<string, { readonly file?: string }>>;
}

export function readCompose(): ComposeFile {
  return Bun.YAML.parse(read('docker-compose.yml')) as ComposeFile;
}

function shortMount(volume: string): Mount {
  const [source = '', target = '', mode = ''] = volume.split(':');
  return { source, target, readOnly: mode.split(',').includes('ro') };
}

export function mountsOf(service: ComposeService): Mount[] {
  return (service.volumes ?? []).map((volume) =>
    typeof volume === 'string'
      ? shortMount(volume)
      : {
          source: String(volume['source']),
          target: String(volume['target']),
          readOnly: volume['read_only'] === true,
        },
  );
}

export const IMAGES = ['server', 'launcher', 'agent', 'skills'] as const;
export type ImageName = (typeof IMAGES)[number];

export const readDockerfile = (image: ImageName) => read(`images/${image}/Dockerfile`);

/** One `FROM` line: the image reference and the stage name it defines, if any. */
export interface FromLine {
  readonly image: string;
  readonly stage: string | undefined;
}

const FROM_LINE = /^FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?\s*$/gim;

export function fromLines(dockerfile: string): FromLine[] {
  return [...dockerfile.matchAll(FROM_LINE)].map((match) => ({
    image: match[1] ?? '',
    stage: match[2],
  }));
}

/** Instructions of the last stage, which becomes the image. */
export function finalStage(dockerfile: string): string {
  const starts = [...dockerfile.matchAll(/^FROM\s/gim)].map((match) => match.index);
  return dockerfile.slice(starts.at(-1) ?? 0);
}

/** Value of `ARG NAME=value`, or undefined. */
export function argDefault(dockerfile: string, name: string): string | undefined {
  return new RegExp(`^ARG\\s+${name}=(\\S+)\\s*$`, 'm').exec(dockerfile)?.[1];
}
