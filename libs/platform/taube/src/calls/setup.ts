import { ok, type AgentId } from '@taube-bot/shared/contracts';
import { configArgvs, effectiveConfigArgv, type ConfigSettings } from '../argv/config';
import { surfacesArgv, versionArgv } from '../argv/sessions';
import { parseEffectiveConfig, type EffectiveConfig } from '../parse/effective-config';
import { parseSurface, type BackendSurface } from '../parse/surfaces';
import type { TaubeResult } from '../result';
import { runCommand, type Launcher } from '../run/execute';
import { runParsed } from '../run/parsed';
import type { TaubeBackend } from '../taube.constants';
import { checkTaubeVersion, type VersionCheck } from '../version/check';

export interface SetupCalls {
  readSurface(agentId: AgentId, backend: TaubeBackend): Promise<TaubeResult<BackendSurface>>;
  readVersion(agentId: AgentId): Promise<TaubeResult<VersionCheck>>;
  /** Runs the `taube config set` calls in order; stops at the first that fails. */
  applyConfig(agentId: AgentId, settings: ConfigSettings): Promise<TaubeResult<undefined>>;
  readEffectiveConfig(
    agentId: AgentId,
    backend: TaubeBackend,
  ): Promise<TaubeResult<EffectiveConfig>>;
}

async function applyAll(
  launcher: Launcher,
  agentId: AgentId,
  settings: ConfigSettings,
): Promise<TaubeResult<undefined>> {
  for (const argv of configArgvs(settings)) {
    const done = await runCommand(launcher, { agentId, argv });
    if (!done.ok) return done;
  }
  return ok(undefined);
}

export function setupCalls(launcher: Launcher): SetupCalls {
  return {
    readSurface: (agentId, backend) =>
      runParsed(launcher, { agentId, argv: surfacesArgv(backend) }, (stdout) =>
        parseSurface(stdout, backend),
      ),
    readVersion: (agentId) =>
      runParsed(launcher, { agentId, argv: versionArgv() }, checkTaubeVersion),
    applyConfig: (agentId, settings) => applyAll(launcher, agentId, settings),
    readEffectiveConfig: (agentId, backend) =>
      runParsed(launcher, { agentId, argv: effectiveConfigArgv(backend) }, parseEffectiveConfig),
  };
}
