import type { ErrorCatalog, ErrorCode } from './error-catalog';

/** Error codes that belong to no domain. */
export const SHARED_ERROR = {
  invalidInput: 'shared.invalid-input',
} as const satisfies ErrorCatalog<'shared'>;

export type SharedErrorCode = ErrorCode<typeof SHARED_ERROR>;
