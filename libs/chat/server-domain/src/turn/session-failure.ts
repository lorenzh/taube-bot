import { CHAT_ERROR } from '@taube-bot/chat/contracts';

// With external MCP enabled, Taube 0.9.0 masks all adapter rejections during
// session setup, including authentication errors. Do not retry the same prompt.
export function sessionFailure(code: string | undefined) {
  if (code === 'auth_required') return CHAT_ERROR.loginExpired;
  if (code === 'mcp_registration_failed' || code === 'mcp_transport_unsupported')
    return CHAT_ERROR.memoryRegistrationFailed;
  return undefined;
}
