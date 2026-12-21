import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { CreateAgentInput, type Agent } from '@taube-bot/agents/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import { existsSync, readlinkSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createAgentsTestSetup,
  removeAgentsTestSetup,
  START,
  type AgentsTestSetup,
} from './agents-test-setup';

const TAUBE = AgentId.parse('taube');
const MINUTE_MS = 60_000;

let setup: AgentsTestSetup;

beforeEach(() => {
  setup = createAgentsTestSetup();
  setup.service.ensureTaube();
});

afterEach(() => removeAgentsTestSetup(setup));

function create(name: string, backend: 'claude' | 'codex' | 'grok' = 'codex'): Agent {
  const created = setup.service.create(CreateAgentInput.parse({ name, backend }));
  if (!created.ok) throw new Error(created.code);
  return created.value;
}

const workspaceOf = (id: string) => join(setup.dataDir, 'workspaces', id);
const homeOf = (id: string) => join(setup.dataDir, 'homes', id);

describe('create', () => {
  it('§9.1: a new agent works as orchestrator', () => {
    expect(create('Mira').workingMode).toBe('orchestrator');
  });

  it('§9.1: the ID is a slug of the first name and a second agent gets a suffix', () => {
    expect<string[]>([create('Mira').id, create('mira').id]).toEqual(['mira', 'mira-2']);
  });

  it('§9.1: no agent can take the ID taube', () => {
    const result = setup.service.create(CreateAgentInput.parse({ name: 'Taube', backend: 'grok' }));

    expect(result).toEqual({ ok: false, code: 'agents.reserved-id' });
  });

  it('§9.2: creates workspace and home with notes, inbox, tasks and CLAUDE.md', () => {
    const { id } = create('Mira');

    expect(readdirSync(workspaceOf(id)).sort()).toEqual(['CLAUDE.md', 'inbox', 'notes', 'tasks']);
    expect(readlinkSync(join(workspaceOf(id), 'CLAUDE.md'))).toBe('AGENTS.md');
    expect(existsSync(homeOf(id))).toBe(true);
  });

  it('stores times in UTC', () => {
    const agent = create('Mira');

    expect(agent.createdAt).toBe(START.toISOString());
    expect(agent.lastActivityAt).toBeNull();
  });
});

describe('ensureTaube', () => {
  it('§9.1: Taube exists after the start and works as orchestrator', () => {
    const taube = setup.service.get(TAUBE);

    expect(taube.ok && taube.value.workingMode).toBe('orchestrator');
    expect(existsSync(join(workspaceOf('taube'), 'notes'))).toBe(true);
  });

  it('§9.1: a second start keeps Taube as the user changed it', () => {
    setup.service.update(TAUBE, { name: 'Dove', backend: 'grok' });

    const taube = setup.service.ensureTaube();

    expect([taube.name, taube.backend]).toEqual(['Dove', 'grok']);
  });
});

describe('list', () => {
  it('§9.1: Taube is always first', () => {
    create('Anna');
    create('Bert');

    expect<string[]>(setup.service.list().map(({ id }) => id)).toEqual(['taube', 'anna', 'bert']);
  });
});

describe('update', () => {
  it('§9.1: rename changes no paths', () => {
    const { id } = create('Mira');
    writeFileSync(join(workspaceOf(id), 'notes', 'memory.md'), 'synthetic note');

    const renamed = setup.service.update(id, { name: 'Mira Research' });

    expect(renamed.ok && [renamed.value.id, renamed.value.name]).toEqual([id, 'Mira Research']);
    expect(existsSync(join(workspaceOf(id), 'notes', 'memory.md'))).toBe(true);
    expect(existsSync(workspaceOf('mira-research'))).toBe(false);
  });

  it('§9.1: backend change refused during a turn', () => {
    const { id } = create('Mira', 'claude');
    setup.runningTurns.add(id);

    expect(setup.service.update(id, { backend: 'codex' })).toEqual({
      ok: false,
      code: 'agents.turn-running',
    });
  });

  it('§9.1: other changes go through during a turn', () => {
    const { id } = create('Mira', 'claude');
    setup.runningTurns.add(id);

    expect(setup.service.update(id, { name: 'Mira 2', backend: 'claude' }).ok).toBe(true);
  });

  it('§9.1: a backend change drops model and effort of the old backend', () => {
    const { id } = create('Mira', 'claude');
    setup.service.update(id, { model: 'synthetic-model', effort: 'high' });

    const changed = setup.service.update(id, { backend: 'grok' });

    expect(changed.ok && [changed.value.model, changed.value.effort]).toEqual([null, null]);
  });

  it('§9.1: null returns the idle time to the server default', () => {
    const { id } = create('Mira');
    setup.service.update(id, { idleMinutes: 45 });
    setup.clock.advance(MINUTE_MS);

    const changed = setup.service.update(id, { idleMinutes: null });

    expect(changed.ok && changed.value.idleMinutes).toBeNull();
    expect(changed.ok && changed.value.updatedAt).toBe('2026-12-21T09:31:00.000Z');
  });
});

describe('delete', () => {
  it('§9.1: Taube cannot be deleted', async () => {
    expect(await setup.service.delete(TAUBE)).toEqual({
      ok: false,
      code: 'agents.taube-undeletable',
    });
    expect(setup.service.get(TAUBE).ok).toBe(true);
  });

  it('§9.1: delete moves workspace and home to the trash', async () => {
    const { id } = create('Mira');
    writeFileSync(join(workspaceOf(id), 'notes', 'memory.md'), 'synthetic note');

    const deleted = await setup.service.delete(id);

    const trash = join(setup.dataDir, 'trash', 'mira-20261221T093000000Z');
    expect(deleted).toEqual({ ok: true, value: { trashFolder: trash } });
    expect(existsSync(join(trash, 'workspace', 'notes', 'memory.md'))).toBe(true);
    expect(existsSync(join(trash, 'home'))).toBe(true);
    expect(existsSync(workspaceOf(id)) || existsSync(homeOf(id))).toBe(false);
    expect(setup.service.get(id)).toEqual({ ok: false, code: 'agents.not-found' });
  });

  it('§9.1: delete runs the registered cleanups before the folders move', async () => {
    const { id } = create('Mira');
    const seen: boolean[] = [];
    setup.service.onDelete((deleted) => {
      seen.push(deleted === id && existsSync(workspaceOf(id)));
    });

    await setup.service.delete(id);

    expect(seen).toEqual([true]);
  });

  it('§9.1: the ID of a deleted agent can be used again', async () => {
    const { id } = create('Mira');
    await setup.service.delete(id);

    expect(create('Mira').id).toBe(id);
  });
});
