import type { AgentApiResponseCode } from '@taube-bot/agent-api/contracts';
import {
  err,
  parseInput,
  SHARED_ERROR,
  type AgentId,
  type Result,
} from '@taube-bot/shared/contracts';
import type { Context } from 'hono';
import type * as z from 'zod';
import { errorResponse } from './error-status';

/** `c.get('agentId')` is the agent the token names; the auth middleware sets it. */
export interface AgentApiEnv {
  Variables: { agentId: AgentId };
}

type Invalid = typeof SHARED_ERROR.invalidInput;

/** The JSON body against a schema; a body that is no JSON is invalid input. */
export async function readBody<Schema extends z.ZodType>(
  c: Context<AgentApiEnv>,
  schema: Schema,
): Promise<Result<z.output<Schema>, Invalid>> {
  try {
    return parseInput(schema, await c.req.json());
  } catch {
    return err(SHARED_ERROR.invalidInput);
  }
}

/** A path parameter or the query against a schema. */
export function readInput<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): Result<z.output<Schema>, Invalid> {
  return parseInput(schema, input);
}

/** Sends a value or the error of a result; the error's code decides the status. */
export function answer<Value>(
  c: Context<AgentApiEnv>,
  result: Result<Value, AgentApiResponseCode>,
  status?: 201,
): Response {
  return result.ok ? c.json(result.value, status) : errorResponse(c, result.code);
}
