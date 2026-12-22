import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { CreateAgentInput, type Agent } from '@taube-bot/agents/contracts';
import { AgentId } from '@taube-bot/shared/contracts';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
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

  it('§9.2: creates workspace and home with notes, inbox, tasks, CLAUDE.md and setup.sh', () => {
    const { id } = create('Mira');

    expect(readdirSync(workspaceOf(id)).sort()).toEqual([
      'CLAUDE.md',
      'inbox',
      'notes',
      'setup.sh',
      'tasks',
    ]);
    expect(readlinkSync(join(workspaceOf(id), 'CLAUDE.md'))).toBe('AGENTS.md');
    expect(existsSync(homeOf(id))).toBe(true);
  });

  it('§9.2: keeps no record when the folders cannot be created', () => {
    // A file where the workspace should go: the folder cannot be created.
    writeFileSync(workspaceOf('mira'), 'synthetic file');

    expect(() => create('Mira')).toThrow();
    expect(setup.service.get(AgentId.parse('mira')).ok).toBe(false);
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
  it('§9.3: editing and clearing instructions keeps the working mode and session', () => {
    const { id } = create('Mira');
    const file = join(workspaceOf(id), 'AGENTS.md');
    setup.runningTurns.add(id);

    expect(setup.service.update(id, { instruction: 'Use short answers.' }).ok).toBe(true);
    const edited = readFileSync(file, 'utf8');
    expect(edited).toContain('# Working mode: orchestrator');
    expect(edited).toEndWith('\n\nUse short answers.\n');

    expect(setup.service.update(id, { instruction: '' }).ok).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe(edited.replace('\nUse short answers.\n', ''));
    expect(setup.service.get(id)).toMatchObject({ value: { instruction: '' } });
    expect(setup.startedSessions).toEqual([]);
  });

  it('§9.3: a failed instruction write leaves the saved instruction unchanged', () => {
    const { id } = create('Mira');
    mkdirSync(join(workspaceOf(id), 'AGENTS.md'));

    expect(setup.service.update(id, { instruction: 'Use short answers.' })).toEqual({
      ok: false,
      code: 'agents.file-write-failed',
    });
    expect(setup.service.get(id)).toMatchObject({ value: { instruction: '' } });
  });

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

  it('§9.1: changing or clearing the model or effort is refused during a turn', () => {
    const { id } = create('Mira');
    const original = { model: 'synthetic', effort: 'high' };
    setup.service.update(id, original);
    setup.runningTurns.add(id);

    for (const patch of [
      { model: 'other' },
      { model: null },
      { effort: 'low' },
      { effort: null },
    ]) {
      expect(setup.service.update(id, patch)).toEqual({ ok: false, code: 'agents.turn-running' });
    }
    expect(setup.service.update(id, { ...original, workingMode: 'self' }).ok).toBe(true);
    expect(setup.service.get(id)).toMatchObject({ value: original });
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

  it('§9.1: a failed cleanup keeps the agent and a retry finishes the delete', async () => {
    const { id } = create('Mira');
    const calls: string[] = [];
    let containerGone = false;
    setup.service.onDelete(() => {
      calls.push('container');
      if (!containerGone) throw new Error('launcher unreachable');
    });
    setup.service.onDelete(() => {
      calls.push('routines');
    });

    expect(await setup.service.delete(id)).toEqual({ ok: false, code: 'agents.delete-failed' });
    expect(calls).toEqual(['container', 'routines']);
    expect(setup.service.get(id).ok).toBe(true);
    expect(existsSync(workspaceOf(id))).toBe(true);

    containerGone = true;
    expect((await setup.service.delete(id)).ok).toBe(true);
    expect(setup.service.get(id).ok).toBe(false);
  });

  it('§9.1: two deletes of one agent run the cleanups once', async () => {
    const { id } = create('Mira');
    let runs = 0;
    setup.service.onDelete(async () => {
      runs += 1;
      await Promise.resolve();
    });

    const results = await Promise.all([setup.service.delete(id), setup.service.delete(id)]);

    expect(results.map((result) => result.ok)).toEqual([true, false]);
    expect(results[1]).toEqual({ ok: false, code: 'agents.not-found' });
    expect(runs).toBe(1);
  });

  it('§9.1: the ID of a deleted agent is never given out again', async () => {
    const { id } = create('Mira');
    await setup.service.delete(id);

    expect(create('Mira').id).toBe(AgentId.parse('mira-2'));
    expect(create('Mira').id).toBe(AgentId.parse('mira-3'));
  });
});
