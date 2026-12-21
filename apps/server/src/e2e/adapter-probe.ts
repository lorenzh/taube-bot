import { FIXED_SESSION_MODES } from '@taube-bot/platform/taube';

// The local test adapter has no session modes. Its dispatch shim strips the mode flag.
export function adapterProbe() {
  return JSON.stringify({
    targets: [{ id: 'claude', modeIds: [FIXED_SESSION_MODES.claude], modelIds: [], effortIds: [] }],
  });
}
