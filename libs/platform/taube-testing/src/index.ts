// Test support only: the real Taube CLI as local processes behind the launcher client
// (spec §13). Never import it in app code.
export { localArgv, type ArgvPlaces } from './local-argv';
export { ECHO_TARGET, scenarioTarget, type Scenario } from './local-container';
export { EXEC_ID_ENV } from './local-exec';
export { startLocalTaube, type LocalTaube, type LocalTaubeOptions } from './local-taube';
export { TAUBE_CLI, TEST_ADAPTER } from './taube-package';
