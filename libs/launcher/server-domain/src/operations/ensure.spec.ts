import { afterEach, describe, expect, it } from 'bun:test';
import { rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { RecordedRequest } from '@taube-bot/launcher/server-data';
import { ContainerName } from '@taube-bot/platform/launcher-contracts';
import {
  ENSURE_RESEARCH,
  inspected,
  launcherFixture,
  managedBy,
  RESEARCH,
  stopFixture,
} from '../testing/launcher-fixture';

const HASH_LABEL = 'taube-bot.config-hash';

/** Docker that keeps the labels of the last created `agent-research`. */
function statefulRoutes(running = false) {
  let labels: Record<string, string> | undefined;
  return {
    'GET /containers/agent-research/json': () =>
      labels === undefined ? { status: 404, json: {} } : inspected(labels, running),
    'POST /containers/create': (request: RecordedRequest) => {
      labels = (request.body as { Labels: Record<string, string> }).Labels;
      return { status: 201, json: { Id: 'c-new' } };
    },
    'DELETE /containers/agent-research': { status: 204 },
  };
}

afterEach(stopFixture);

describe('ensure', () => {
  it('§3.3: creates a missing container from the template with the config hash as label', async () => {
    const { launcher, find } = launcherFixture(statefulRoutes());

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toEqual({
      ok: true,
      value: { action: 'created', containerId: 'c-new' },
    });
    const create = find('POST /containers/create');
    expect(create?.query.get('name')).toBe('agent-research');
    expect(create?.body).toMatchObject({ Labels: { [HASH_LABEL]: expect.any(String) } });
  });

  it('§3.3: leaves a container whose config hash matches', async () => {
    const { launcher, calls } = launcherFixture(statefulRoutes());
    await launcher.ensure(RESEARCH, ENSURE_RESEARCH);

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toEqual({
      ok: true,
      value: { action: 'unchanged', containerId: 'c-existing' },
    });
    expect(calls().filter((call) => call === 'POST /containers/create')).toHaveLength(1);
  });

  it('§3.3: recreates when the template hash changes', async () => {
    const { launcher, calls } = launcherFixture({
      ...statefulRoutes(),
      'GET /containers/agent-research/json': inspected(
        { ...managedBy('agent'), [HASH_LABEL]: 'old-template' },
        false,
      ),
    });

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toMatchObject({
      ok: true,
      value: { action: 'recreated' },
    });
    expect(calls()).toContain('DELETE /containers/agent-research');
  });

  it('§3.3: recreates a stopped container when the Claude token changes', async () => {
    const { launcher } = launcherFixture(statefulRoutes());
    await launcher.ensure(RESEARCH, ENSURE_RESEARCH);

    const changed = await launcher.ensure(RESEARCH, { ...ENSURE_RESEARCH, claudeToken: 'new' });

    expect(changed).toMatchObject({ ok: true, value: { action: 'recreated' } });
  });

  it('§3.3: refuses to recreate an outdated container that still runs', async () => {
    const { launcher, calls } = launcherFixture({
      ...statefulRoutes(),
      'GET /containers/agent-research/json': inspected(
        { ...managedBy('agent'), [HASH_LABEL]: 'old-template' },
        true,
      ),
    });

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.container-running',
    });
    expect(calls()).not.toContain('DELETE /containers/agent-research');
  });

  it('§3.2: gives the role taube only to the agent taube', async () => {
    const { launcher, calls } = launcherFixture(statefulRoutes());

    const result = await launcher.ensure(RESEARCH, { ...ENSURE_RESEARCH, role: 'taube' });

    expect(result).toEqual({ ok: false, code: 'launcher.role-mismatch' });
    expect(calls()).toEqual([]);
  });

  it('§10.3: fails without a pull when the agent image is not built', async () => {
    const { launcher, calls } = launcherFixture({
      ...statefulRoutes(),
      'GET /images/taube-bot/agent:current/json': { status: 404, json: {} },
    });

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.image-missing',
    });
    expect(calls().some((call) => call.startsWith('POST /images'))).toBe(false);
  });

  it('§3.3: recreate replaces a container even when nothing changed', async () => {
    const { launcher, calls } = launcherFixture(statefulRoutes());
    await launcher.ensure(RESEARCH, ENSURE_RESEARCH);

    const result = await launcher.recreate(RESEARCH, ENSURE_RESEARCH);

    expect(result).toMatchObject({ ok: true, value: { action: 'recreated' } });
    expect(calls()).toContain('DELETE /containers/agent-research');
  });

  it('§11.7: creates a login container with its fixed name', async () => {
    const { launcher, find } = launcherFixture({
      'GET /containers/login-codex/json': { status: 404, json: {} },
      'POST /containers/create': { status: 201, json: { Id: 'c-login' } },
    });

    const result = await launcher.ensure(ContainerName.parse('login-codex'), {
      ...ENSURE_RESEARCH,
      role: 'login-codex',
    });

    expect(result).toMatchObject({ ok: true, value: { action: 'created' } });
    expect(find('POST /containers/create')?.query.get('name')).toBe('login-codex');
  });

  it('§8.5: refuses a workspace that is a symlink to the host root and logs it', async () => {
    const { launcher, dataDir, calls, logLines } = launcherFixture(statefulRoutes());
    rmSync(join(dataDir, 'workspaces', 'research'), { recursive: true });
    symlinkSync('/', join(dataDir, 'workspaces', 'research'));

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.mount-rejected',
    });
    expect(calls()).not.toContain('POST /containers/create');
    expect(logLines.join('\n')).toContain('launcher.mount-rejected');
  });

  it('§8.1: leaves a container of the same name that the launcher did not create', async () => {
    const { launcher, calls } = launcherFixture({
      ...statefulRoutes(),
      'GET /containers/agent-research/json': inspected({}, false),
    });

    expect(await launcher.ensure(RESEARCH, ENSURE_RESEARCH)).toEqual({
      ok: false,
      code: 'launcher.forbidden-container',
    });
    expect(calls()).not.toContain('DELETE /containers/agent-research');
  });

  it('§2.3: two ensures of the same container at once create it only once', async () => {
    const { launcher, calls } = launcherFixture(statefulRoutes());

    const results = await Promise.all([
      launcher.ensure(RESEARCH, ENSURE_RESEARCH),
      launcher.ensure(RESEARCH, ENSURE_RESEARCH),
    ]);

    expect(results.map((result) => result.ok && result.value.action)).toEqual([
      'created',
      'unchanged',
    ]);
    expect(calls().filter((call) => call === 'POST /containers/create')).toHaveLength(1);
  });
});
