import type { ErrorCatalog, ErrorCode } from '@taube-bot/shared/contracts';

export const SERVER_KIT_ERROR = {
  configInvalid: 'server-kit.config-invalid',
} as const satisfies ErrorCatalog<'server-kit'>;

export type ServerKitErrorCode = ErrorCode<typeof SERVER_KIT_ERROR>;
