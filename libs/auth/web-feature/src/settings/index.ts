// Second entry point: the settings sections are loaded only with the lazy settings page. Behind
// the main entry they would stay in the initial bundle, because the workspace libraries declare
// no `sideEffects: false`.
export { DeviceSettings } from '../sections/device-settings';
export { PasskeySettings } from '../sections/passkey-settings';
