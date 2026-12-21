import * as z from 'zod';

// The parts of Docker Engine API answers (version 1.44) that the launcher reads.
// Docker is outside input, so every answer is parsed; other fields are dropped.

const Labels = z
  .record(z.string(), z.string())
  .nullish()
  .transform((labels) => labels ?? {});

export const DockerInfo = z.object({ MemTotal: z.number(), NCPU: z.number() });
export type DockerInfo = z.infer<typeof DockerInfo>;

export const DockerImage = z.object({ Id: z.string() });

export const DockerContainer = z.object({
  Id: z.string(),
  State: z.object({ Status: z.string(), Running: z.boolean() }),
  Config: z.object({ Labels }),
});
export type DockerContainer = z.infer<typeof DockerContainer>;

export const DockerContainerSummary = z.object({
  Id: z.string(),
  Names: z.array(z.string()),
  State: z.string(),
  Labels,
});
export type DockerContainerSummary = z.infer<typeof DockerContainerSummary>;

export const DockerCreated = z.object({ Id: z.string() });

export const DockerExec = z.object({ Running: z.boolean(), ExitCode: z.number().nullable() });
export type DockerExec = z.infer<typeof DockerExec>;

export const DockerEvent = z.object({
  Type: z.string(),
  Action: z.string(),
  Actor: z.object({
    ID: z.string(),
    Attributes: z.record(z.string(), z.string()).default({}),
  }),
  /** Seconds since the epoch. */
  time: z.number(),
});
export type DockerEvent = z.infer<typeof DockerEvent>;

/** Why a Docker call failed: 404, 409, or anything else. */
export type DockerFailure = 'not-found' | 'conflict' | 'failed';

/** Body of `POST /containers/create` (the launcher fills it from its template). */
export interface ContainerCreateBody {
  readonly Image: string;
  readonly Hostname: string;
  readonly Env: readonly string[];
  readonly Labels: Readonly<Record<string, string>>;
  readonly Cmd?: readonly string[];
  readonly HostConfig: {
    readonly Mounts: readonly DockerMount[];
    readonly NetworkMode: string;
    readonly Memory: number;
    readonly MemorySwap: number;
    readonly NanoCpus: number;
    readonly Init: boolean;
    readonly Privileged: boolean;
    readonly CapAdd: readonly string[];
    readonly SecurityOpt: readonly string[];
    readonly PidsLimit: number;
  };
}

export type DockerMount =
  | {
      readonly Type: 'bind';
      readonly Source: string;
      readonly Target: string;
      readonly ReadOnly: boolean;
    }
  | {
      readonly Type: 'tmpfs';
      readonly Target: string;
      readonly TmpfsOptions: { readonly SizeBytes: number; readonly Mode: number };
    };

/** Body of `POST /containers/{id}/exec`. */
export interface ExecCreateBody {
  readonly Cmd: readonly string[];
  readonly Env: readonly string[];
  readonly WorkingDir?: string;
  readonly Tty: boolean;
  readonly AttachStdin: boolean;
  readonly AttachStdout: true;
  readonly AttachStderr: true;
}
