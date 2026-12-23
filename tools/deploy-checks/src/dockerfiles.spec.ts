import { TESTED_TAUBE_VERSIONS } from '@taube-bot/platform/taube';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  argDefault,
  finalStage,
  fromLines,
  IMAGES,
  readDockerfile,
  WORKSPACE_ROOT,
} from './deploy-files';

/** `name:version@sha256:<digest>`: a version tag and the digest of its multi-arch index. */
const PINNED_IMAGE = /^[a-z0-9./-]+:\d[\w.-]*@sha256:[a-f0-9]{64}$/;
/** A release, or a prerelease such as `0.8.1-next.270`. */
const EXACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/** Build arguments of the agent image (spec §10.3). */
const AGENT_VERSIONS = [
  'TAUBE_VERSION',
  'CLAUDE_CODE_VERSION',
  'CLAUDE_AGENT_ACP_VERSION',
  'CODEX_VERSION',
  'CODEX_ACP_VERSION',
  'GROK_VERSION',
] as const;

const agent = readDockerfile('agent');

describe('Dockerfiles', () => {
  it.each(IMAGES)('§10.3: images/%s uses the Bun version from CI', (image) => {
    const manifest = readFileSync(join(WORKSPACE_ROOT, 'package.json'), 'utf8');
    const { packageManager } = JSON.parse(manifest) as { packageManager: string };
    const bases = fromLines(readDockerfile(image)).filter((base) =>
      base.image.startsWith('oven/bun:'),
    );

    expect(bases.length).toBeGreaterThan(0);
    for (const base of bases) {
      const version = base.image.slice('oven/bun:'.length).split('-')[0];
      expect(`bun@${version}`).toBe(packageManager);
    }
  });

  it.each(IMAGES)('§10.3: images/%s pins every base image by version and digest', (image) => {
    const dockerfile = readDockerfile(image);
    const stages = new Set(fromLines(dockerfile).map(({ stage }) => stage));
    const external = fromLines(dockerfile).filter(({ image: from }) => !stages.has(from));

    expect(external.length).toBeGreaterThan(0);
    for (const { image: from } of external) expect(from).toMatch(PINNED_IMAGE);
  });

  it('§1.1: the server image runs as a non-root user and has no Docker client', () => {
    const server = readDockerfile('server');

    expect(finalStage(server)).toMatch(/^USER\s+[1-9]\d*:[1-9]\d*\s*$/m);
    expect(server).not.toMatch(/docker-ce|docker\.io|docker-cli|COPY --from=docker/i);
  });

  it('§11.4: the server image puts taube-bot-admin on the PATH', () => {
    expect(finalStage(readDockerfile('server'))).toMatch(/\/usr\/local\/bin\/taube-bot-admin/);
  });

  it('§10.2: the agent image runs tini as PID 1', () => {
    expect(finalStage(agent)).toMatch(/^ENTRYPOINT\s+\["\/usr\/bin\/tini",/m);
  });

  it.each(AGENT_VERSIONS)('§10.3: the agent image pins %s as a build argument', (name) => {
    expect(argDefault(agent, name)).toMatch(EXACT_VERSION);
  });

  it('§10.3: the agent image installs the Taube version of @losoft/taube/contract, and it is a tested one', () => {
    const manifest = JSON.parse(readFileSync(join(WORKSPACE_ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    const version = argDefault(agent, 'TAUBE_VERSION');

    expect(manifest.dependencies['@losoft/taube']).toBe(version);
    expect(TESTED_TAUBE_VERSIONS).toContain(version as (typeof TESTED_TAUBE_VERSIONS)[number]);
  });

  it('§10.3: the agent image installs codex-acp 2.15.0', () => {
    expect(argDefault(agent, 'CODEX_ACP_VERSION')).toBe('2.15.0');
  });

  it('§4.1: the agent image ships ta in /usr/local/bin and points it at the server on port 8081', () => {
    const final = finalStage(agent);

    expect(final).toMatch(/^COPY --from=ta \S+ \/usr\/local\/bin\/ta\s*$/m);
    expect(final).toMatch(/TAUBE_BOT_API=http:\/\/server:8081/);
  });
});

it('pins the skills CLI and runs the installer without root privileges', () => {
  const image = readDockerfile('skills');
  expect(image).toMatch(/skills@\d+\.\d+\.\d+/);
  expect(finalStage(image)).toMatch(/^USER 10001:10001$/m);
});

describe('agent desktop', () => {
  const final = finalStage(agent);

  it('ships taube-live, the desktop bridge the server execs, in /usr/local/bin', () => {
    expect(agent).toMatch(
      /bun build apps\/ta\/src\/desktop\/main\.ts --compile --outfile \/out\/taube-live/,
    );
    expect(final).toMatch(/^COPY --from=ta \/out\/taube-live \/usr\/local\/bin\/taube-live\s*$/m);
  });

  it('installs Xvnc, the XFCE desktop, its applications and wmctrl from Debian', () => {
    for (const name of [
      'tigervnc-standalone-server',
      'xfwm4',
      'xfce4-panel',
      'xfdesktop4',
      'xfce4-terminal',
      'thunar',
      'mousepad',
      'dbus-daemon',
      'wmctrl',
    ]) {
      expect(final).toMatch(new RegExp(`apt-get install[^\\n]*(?:\\\\\\n[^\\n]*)*\\b${name}\\b`));
    }
  });

  it('ships Chrome and a launcher for its existing desktop window', () => {
    expect(agent).toContain('google-chrome-stable');
    expect(final).toContain('/usr/lib/taube-chrome/chrome');
    expect(final).toContain('/usr/local/lib/taube-bot/browser');
    expect(final).toContain('/usr/local/bin/taube-browser');
  });

  it('runs the desktop as its own unprivileged user with private folders', () => {
    expect(final).toMatch(/useradd --system --uid 1500 --gid taube-desktop/);
    expect(final).toMatch(/--shell \/usr\/sbin\/nologin taube-desktop/);
    expect(final).toMatch(/chmod 0700 \/home\/taube-desktop/);
    expect(final).toMatch(/install -d -o taube-desktop -g taube-desktop -m 0750 \/run\/taube-live/);
  });

  it('publishes no port and stays root for the agents', () => {
    expect(agent).not.toMatch(/^\s*EXPOSE\b/m);
    expect(final).not.toMatch(/^\s*USER\b/m);
  });
});
