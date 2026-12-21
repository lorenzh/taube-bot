import {
  ExecInputRequest,
  ExecRequest,
  KillRequest,
  LAUNCHER_ROUTES,
} from '@taube-bot/platform/launcher-contracts';
import type { Launcher } from '@taube-bot/launcher/server-domain';
import type { Context, Hono } from 'hono';
import { body, containerParam, execIdParam } from '../http/parse';
import { errorResponse, ndjsonResponse } from '../http/responses';

async function startExec(c: Context, launcher: Launcher): Promise<Response> {
  const name = containerParam(c);
  if (!name.ok) return errorResponse(c, name.code);
  const request = await body(c, ExecRequest);
  if (!request.ok) return errorResponse(c, request.code);
  const session = await launcher.exec(name.value, request.value);
  if (!session.ok) return errorResponse(c, session.code);
  return ndjsonResponse(session.value.frames, session.value.detach);
}

async function onExec(
  c: Context,
  run: (execId: Parameters<Launcher['kill']>[0]) => ReturnType<Launcher['kill']>,
): Promise<Response> {
  const execId = execIdParam(c);
  if (!execId.ok) return errorResponse(c, execId.code);
  const result = await run(execId.value);
  return result.ok ? c.body(null, 204) : errorResponse(c, result.code);
}

/** `exec` streams frames as JSON lines; `input` and `kill` address a running exec (spec §8.1). */
export function addExecRoutes(app: Hono, launcher: Launcher): void {
  app.post(LAUNCHER_ROUTES.exec, (c) => startExec(c, launcher));
  app.post(LAUNCHER_ROUTES.input, async (c) => {
    const request = await body(c, ExecInputRequest);
    if (!request.ok) return errorResponse(c, request.code);
    return onExec(c, (execId) => launcher.input(execId, request.value.data));
  });
  app.post(LAUNCHER_ROUTES.kill, async (c) => {
    const request = await body(c, KillRequest);
    if (!request.ok) return errorResponse(c, request.code);
    return onExec(c, (execId) => launcher.kill(execId, request.value.signal));
  });
  app.get(LAUNCHER_ROUTES.events, () => {
    const abort = new AbortController();
    return ndjsonResponse(launcher.events(abort.signal), () => abort.abort());
  });
}
