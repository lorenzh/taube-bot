import { Backend, type BackendState, type LoginCommand } from '@taube-bot/logins/contracts';
import { loginRecords, type LoginRecords } from '@taube-bot/logins/server-data';
import { agentContainerName } from '@taube-bot/platform/launcher-contracts';
import type { AgentId } from '@taube-bot/shared/contracts';
import { expectedMode, probe } from './probe';
import { sessions } from './pty';
import type { LoginOptions } from './ports';
export type { LoginOptions, LoginLauncher } from './ports';

function commands(
  options: LoginOptions,
  records: LoginRecords,
  flows: ReturnType<typeof sessions>,
) {
  return async (cmd: LoginCommand) => {
    const { backend } = cmd;
    switch (cmd.action) {
      case 'default':
        records.prefer(backend);
        return true;
      case 'mode': {
        const row = records.read('grok');
        if (!row?.modes.includes(cmd.mode)) return false;
        records.save(backend, {
          mode: cmd.mode,
          state: row.state === 'missing-mode' ? 'ready' : row.state,
        });
        options.refresh(backend, true);
        return true;
      }
      case 'start':
        return flows.begin(backend);
      case 'cancel':
        return flows.input(backend, cmd.id);
      case 'code':
        return flows.input(backend, cmd.id, cmd.code);
    }
  };
}

function status(options: LoginOptions, records: LoginRecords, flows: ReturnType<typeof sessions>) {
  const token = () => {
    const sealed = records.read('claude')?.sealed;
    return sealed ? options.cipher?.open(sealed) : undefined;
  };
  function list(): BackendState[] {
    const preferred = Backend.options.find((key) => records.read(key)?.preferred) ?? 'claude';
    return Backend.options.map((backend) => {
      const row = records.read(backend) ?? {
        sealed: null,
        lastSuccess: null,
        lastFailure: null,
        modes: [],
        state: 'unknown' as const,
      };
      const lost = backend === 'claude' && row.sealed && !token();
      return {
        backend,
        preferred: backend === preferred,
        ...flows.view(backend),
        lastSuccess: row.lastSuccess,
        lastFailure: row.lastFailure,
        mode: expectedMode(records, backend),
        modes: row.modes,
        state: lost ? 'key-lost' : row.state,
      };
    });
  }
  function targets() {
    return list().flatMap(({ backend, state }) => {
      const row = records.read(backend);
      if (!row || state !== 'ready') return [];
      return [{ target: backend, models: row.models, efforts: row.efforts }];
    });
  }
  return { list, token, targets, grokMode: () => expectedMode(records, 'grok') ?? undefined };
}

export function openLogins(options: LoginOptions) {
  const records = loginRecords(options.db);
  const flows = sessions(options, records);
  const checked = new Set<Backend>();
  return {
    ...status(options, records, flows),
    modeMissing: (backend: Backend) => records.read(backend)?.state === 'missing-mode',
    command: commands(options, records, flows),
    turn(backend: Backend, result: 'finished' | 'loginExpired') {
      const now = options.clock.now().toISOString();
      if (result === 'finished') records.save(backend, { lastSuccess: now });
      else {
        records.save(backend, { lastFailure: now, state: 'expired' });
        options.refresh(backend, false);
        checked.delete(backend);
      }
    },
    async check(agent: AgentId, backend: Backend, changed: boolean, signal: AbortSignal) {
      if (!changed && checked.has(backend) && records.read(backend)?.state === 'ready') return;
      const container = agentContainerName(agent);
      const state = await probe(options, records, { backend, container, signal });
      if (state === 'ready') {
        checked.add(backend);
        return;
      }
      return state === 'missing-mode'
        ? ('session-mode-missing' as const)
        : ('login-missing' as const);
    },
  };
}
export type LoginService = ReturnType<typeof openLogins>;
