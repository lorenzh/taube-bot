import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { CreateAgentInput, type Agent } from '@taube-bot/agents/contracts';
import { lstatSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createAgentsTestSetup,
  removeAgentsTestSetup,
  type AgentsTestSetup,
} from './agents-test-setup';

let setup: AgentsTestSetup;

beforeEach(() => {
  setup = createAgentsTestSetup();
});

afterEach(() => removeAgentsTestSetup(setup));

function create(setupScript: string): Agent {
  const input = CreateAgentInput.parse({ name: 'Mira', backend: 'codex', setupScript });
  const created = setup.service.create(input);
  if (!created.ok) throw new Error(created.code);
  return created.value;
}

const scriptPath = () => join(setup.dataDir, 'workspaces', 'mira', 'setup.sh');

describe('the agent setup script lives in /workspace/setup.sh', () => {
  it('§3.4: creating an agent writes its first setup.sh', () => {
    const agent = create('apt-get install -y jq\n');

    expect(readFileSync(scriptPath(), 'utf8')).toBe('apt-get install -y jq\n');
    expect([agent.setupScript, agent.setupScriptState]).toEqual(['apt-get install -y jq\n', 'ok']);
  });

  it('§3.4: reading an agent shows the script as the agent changed it', () => {
    const { id } = create('apt-get install -y jq\n');
    writeFileSync(scriptPath(), 'pip install synthetic-tool\n');

    const agent = setup.service.get(id);

    expect(agent.ok && agent.value.setupScript).toBe('pip install synthetic-tool\n');
  });

  it('§3.2: an agent with a link at setup.sh reads as not a file', () => {
    const { id } = create('');
    rmSync(scriptPath());
    symlinkSync(join(setup.dataDir, 'db', 'taube-bot.sqlite'), scriptPath());

    const agent = setup.service.get(id);

    expect(agent.ok && [agent.value.setupScript, agent.value.setupScriptState]).toEqual([
      '',
      'not-a-file',
    ]);
  });

  it('§3.4: a change from the settings writes setup.sh and replaces a link there', () => {
    const { id } = create('');
    rmSync(scriptPath());
    symlinkSync(join(setup.dataDir, 'db', 'taube-bot.sqlite'), scriptPath());

    const changed = setup.service.update(id, { setupScript: 'apt-get install -y ripgrep\n' });

    expect(changed.ok && changed.value.setupScript).toBe('apt-get install -y ripgrep\n');
    expect(lstatSync(scriptPath()).isSymbolicLink()).toBe(false);
  });
});
