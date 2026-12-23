import { SkillsCommand } from '@taube-bot/agents/contracts/skills';
import { bodyLimit } from 'hono/body-limit';
import type { SubagentTarget } from '@taube-bot/agents/contracts';
import { DEFAULT_MAX_SESSIONS } from '@taube-bot/runtime/server-domain';
import { createAgentsRoutes } from '@taube-bot/agents/server-api';
import { openSkills, openAgents, type AgentsService } from '@taube-bot/agents/server-domain';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import { Hono, type MiddlewareHandler } from 'hono';
import { publishLiveDefaults } from './live/settings';

export const AGENTS_PATH = '/api/agents';

export interface AgentsStart {
  readonly startNewSession: (id: AgentId) => void;
  readonly targets?: () => SubagentTarget[];
  readonly db: Database;
  /** `DATA` (spec §3.1). */
  readonly dataDir: string;
  readonly clock: Clock;
  readonly logger: Logger;
  /** Session check in front of the routes. */
  readonly guard: MiddlewareHandler;
  /** Answered by the container control; a running turn blocks changes (spec §9.1). */
  readonly isTurnRunning: (id: AgentId) => boolean;
}

export interface StartedAgents {
  readonly service: AgentsService;
  readonly routes: Hono;
  readonly skills: ReturnType<typeof openSkills>;
  readonly skillRoutes: Hono;
}

/**
 * Wires the agents domain and makes sure the built-in agent Taube exists (spec §9.1).
 * Other domains register their cleanup with `service.onDelete`.
 */
export function startAgents({ guard, ...setup }: AgentsStart): StartedAgents {
  const prepareSkills = (id: AgentId) => {
    skills.prepare(id);
    publishLiveDefaults(setup.dataDir, id);
  };
  const service: AgentsService = openAgents({
    ...setup,
    prepareSkills,
    maxSessions: DEFAULT_MAX_SESSIONS,
  });
  const skills = openSkills({
    db: setup.db,
    dataDir: setup.dataDir,
    now: () => setup.clock.now().toISOString(),
  });
  service.ensureTaube();
  const skillRoutes = new Hono();
  skillRoutes.use(guard);
  skillRoutes.post('/', bodyLimit({ maxSize: 1024 * 1024 }), async (c) => {
    c.header('Cache-Control', 'no-store');
    const value = SkillsCommand.safeParse(await c.req.json().catch(() => null));
    if (!value.success) return c.body(null, 400);
    return c.json(await skills.owner(value.data));
  });
  return {
    skills,
    skillRoutes,
    service,
    routes: createAgentsRoutes({ service, guard, targets: setup.targets }),
  };
}
