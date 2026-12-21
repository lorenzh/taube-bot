// Test support for other projects (`@taube-bot/platform/launcher-client/testing`): a fake of
// the launcher HTTP API built from the contracts. Never import it in app code.
export {
  errorResponse,
  FAKE_SECRET,
  jsonResponse,
  lines,
  noContent,
  startFakeLauncher,
  streamResponse,
  type FakeCall,
  type FakeLauncher,
  type Handler,
  type Operation,
  type StreamOptions,
} from './fake-launcher';
export { useFakeLauncher, type FakeSetup } from './use-fake-launcher';
