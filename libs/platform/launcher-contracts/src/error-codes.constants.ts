import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

/** Error codes of the launcher API (spec §8.1). */
export const LAUNCHER_ERROR = {
  /** The request lacks the shared secret or carries a wrong one. */
  unauthorized: 'launcher.unauthorized',
  /** The body or a parameter does not match the schema, unknown fields included. */
  invalidRequest: 'launcher.invalid-request',
  /** The name is not `agent-<id>` or `login-<backend>`, such as `nginx` or `server`. */
  forbiddenContainer: 'launcher.forbidden-container',
  /** The role does not fit the container name, e.g. role `taube` for `agent-research`. */
  roleMismatch: 'launcher.role-mismatch',
  containerNotFound: 'launcher.container-not-found',
  containerNotRunning: 'launcher.container-not-running',
  /** `ensure` found an outdated container that still runs; stop it first (spec §3.3). */
  containerRunning: 'launcher.container-running',
  /** The agent image is not built on this host; the launcher never pulls (spec §10.3). */
  imageMissing: 'launcher.image-missing',
  /** Starting would exceed the agent memory budget (spec §8.4). */
  budgetExceeded: 'launcher.budget-exceeded',
  /** No running exec with this ID takes input. */
  execNotFound: 'launcher.exec-not-found',
  /** Docker answered with an error the launcher does not expect. */
  dockerFailed: 'launcher.docker-failed',
} as const satisfies ErrorCatalog<'launcher'>;

export type LauncherErrorCode = ErrorCode<typeof LAUNCHER_ERROR>;

/** Body of every error response of the launcher API. */
export interface LauncherErrorBody {
  readonly code: LauncherErrorCode;
}
