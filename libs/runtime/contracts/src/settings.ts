// Second entry point (`@taube-bot/runtime/contracts/settings`): the settings and the memory
// budget without the container status. The status schema holds a `z.discriminatedUnion` of
// `z.literal`s, which would keep those zod classes in the initial bundle of the app as soon as
// a lazy page imports the main entry (the workspace libraries declare no `sideEffects: false`).
export { RUNTIME_ERROR, type RuntimeErrorCode } from './error-codes.constants';
export { agentBudgetMib, checkMemoryBudget, largestMemoryPerContainerMib } from './memory-budget';
export {
  DEFAULT_MAX_RUNNING,
  IDLE_MINUTES,
  MEMORY_PER_CONTAINER_MIB,
  MIB_PER_GIB,
  SYSTEM_RESERVE_MIB,
} from './runtime.constants';
export {
  IdleMinutes,
  MaxRunning,
  MemoryPerContainerMib,
  RuntimeSettings,
} from './runtime-settings';
