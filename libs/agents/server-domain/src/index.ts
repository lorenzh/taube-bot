export { createAgentFolders, type AgentFolders, type FolderSystem } from './agent-folders';
export { slugFromName, type AgentIdError } from './agent-slug';
export type { AgentDeletionHook, AgentsDependencies } from './agents-dependencies';
export { createAgentsService, type AgentsService } from './agents-service';
export type { DeleteAgentError, DeletedAgent } from './delete-agent';
export type { UpdateAgentError } from './update-agent';
export { openAgents, type AgentsSetup } from './open-agents';
export {
  createInstructionFiles,
  type FileWriteError,
  type InstructionFiles,
  type InstructionFilesSetup,
  type RenderedFiles,
} from './instructions/instruction-files';
export {
  renderGlobalInstructions,
  type GlobalInstructionsError,
  type GlobalInstructionsInput,
} from './instructions/render-global';
export {
  renderWorkspaceInstructions,
  type WorkspaceInstructionsInput,
} from './instructions/render-workspace';
export {
  createAgentSetupScripts,
  type AgentSetupScript,
  type AgentSetupScripts,
} from './setup/agent-setup-scripts';
export { setupHash, type SetupHashInput } from './setup/setup-hash';
export type { SetupRun, SetupRunner } from './setup/setup-runner';
export {
  createSetupRuns,
  openSetupRuns,
  type SetupError,
  type SetupInput,
  type SetupReport,
  type SetupRuns,
  type SetupRunsSetup,
} from './setup/setup-runs';
export { readGlobalFiles, openProposals, type Proposals, type Decision } from './proposals';
export { openSkills } from './skills';
