import { AgentId } from '@taube-bot/shared/contracts';
import * as z from 'zod';
import {
  AGENT_NAME_MAX_LENGTH,
  BACKENDS,
  DEFAULT_WORKING_MODE,
  IDLE_MINUTES,
  INSTRUCTION_MAX_BYTES,
  MODEL_ID_MAX_LENGTH,
  SETUP_KINDS,
  SETUP_SCRIPT_MAX_BYTES,
  SETUP_SCRIPT_STATES,
  WORKING_MODES,
} from './agents.constants';
import { utf8Length } from './utf8-length';

export const Backend = z.enum(BACKENDS);
export type Backend = z.infer<typeof Backend>;

export const WorkingMode = z.enum(WORKING_MODES);
export type WorkingMode = z.infer<typeof WorkingMode>;

/** Idle time override of one agent in whole minutes (spec §2.1, §9.1, E76). */
export const IdleMinutes = z.int().min(IDLE_MINUTES.min).max(IDLE_MINUTES.max);

export const AgentName = z.string().trim().min(1).max(AGENT_NAME_MAX_LENGTH);

/** Model or effort ID; checked against the backend's last model probe later (spec §9.1, E70). */
const ModelId = z.string().trim().min(1).max(MODEL_ID_MAX_LENGTH);

/** The agent's instruction, stored in the database (spec §9.3: at most 16 KB per layer). */
export const Instruction = z.string().refine((text) => utf8Length(text) <= INSTRUCTION_MAX_BYTES, {
  message: `at most ${INSTRUCTION_MAX_BYTES} bytes`,
});

/** The agent's setup script (spec §3.4); `/workspace/setup.sh` holds it, and the agent may change it. */
export const SetupScript = z.string().refine((text) => utf8Length(text) <= SETUP_SCRIPT_MAX_BYTES, {
  message: `at most ${SETUP_SCRIPT_MAX_BYTES} bytes`,
});

export const SetupScriptState = z.enum(SETUP_SCRIPT_STATES);
export type SetupScriptState = z.infer<typeof SetupScriptState>;

const UtcTime = z.iso.datetime();

/** An agent as the API returns it. Times are UTC ISO strings. */
export const Agent = z.object({
  id: AgentId,
  name: z.string(),
  backend: Backend,
  model: z.string().nullable(),
  effort: z.string().nullable(),
  workingMode: WorkingMode,
  /** `null`: the idle time of the server settings applies. */
  idleMinutes: IdleMinutes.nullable(),
  instruction: z.string(),
  /** Content of `/workspace/setup.sh`; empty unless `setupScriptState` is `ok`. */
  setupScript: z.string(),
  setupScriptState: SetupScriptState,
  createdAt: UtcTime,
  updatedAt: UtcTime,
  lastActivityAt: UtcTime.nullable(),
});
export type Agent = z.infer<typeof Agent>;

/** Body of `POST /api/agents`. The ID is derived from the name and cannot be chosen. */
export const CreateAgentInput = z.strictObject({
  name: AgentName,
  backend: Backend,
  model: ModelId.optional(),
  effort: ModelId.optional(),
  workingMode: WorkingMode.default(DEFAULT_WORKING_MODE),
  idleMinutes: IdleMinutes.optional(),
  instruction: Instruction.default(''),
  setupScript: SetupScript.default(''),
});
export type CreateAgentInput = z.infer<typeof CreateAgentInput>;

/** Body of `PATCH /api/agents/:id`. `null` clears an optional field. */
export const UpdateAgentInput = z.strictObject({
  name: AgentName.optional(),
  backend: Backend.optional(),
  model: ModelId.nullable().optional(),
  effort: ModelId.nullable().optional(),
  workingMode: WorkingMode.optional(),
  idleMinutes: IdleMinutes.nullable().optional(),
  instruction: Instruction.optional(),
  setupScript: SetupScript.optional(),
});
export type UpdateAgentInput = z.infer<typeof UpdateAgentInput>;

/** Which setup script runs: `DATA/global/setup.sh` or the agent's own (spec §3.4). */
export const SetupKind = z.enum(SETUP_KINDS);
export type SetupKind = z.infer<typeof SetupKind>;
