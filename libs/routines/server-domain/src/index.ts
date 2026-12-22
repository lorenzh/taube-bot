import { RoutineInput } from '@taube-bot/routines/contracts';
import type { Database } from '@taube-bot/platform/db';
import type { Clock, Timer } from '@taube-bot/platform/server-kit';
import { type AgentId, RequestId } from '@taube-bot/shared/contracts';
import type { Routine, RoutineCommand, RoutineAnswer } from '@taube-bot/routines/contracts';
import { repository } from '@taube-bot/routines/server-data';
import { schedule } from './schedule';

interface Options {
  db: Database;
  clock: Clock;
  timezone: string;
  enqueue(agent: AgentId, content: string): RequestId | undefined;
  completed(request: RequestId): { ok: boolean; text: string } | undefined;
  wake(agent: AgentId): void;
  failed?(): void;
  notify(agent: AgentId, text: string, request?: RequestId): void;
}
type Store = ReturnType<typeof repository>;
const LIMIT = 10;
const CATCH_UP = 7200000;
const GAP = 30000;
const MAX_WAIT = 86400000;
function plan(store: Store, clock: Clock, timezone: string, row: Routine) {
  const next = schedule(row.schedule, timezone)?.nextRun(clock.now());
  if (!next) return 'schedule' as const;
  store.save({ ...row, timezone, nextRun: row.enabled ? next.toISOString() : null });
  return null;
}

function commandHandler(store: Store, { timezone, clock }: Options) {
  return (agentId: AgentId, cmd: RoutineCommand): RoutineAnswer => {
    const list = () => store.list(agentId);
    const answer = (
      error: RoutineAnswer['error'] = null,
      history: RoutineAnswer['history'] = [],
    ) => ({ timezone, error, history, routines: list() });
    if (cmd.action === 'list') return answer();
    if (cmd.action === 'add') {
      if (list().length >= LIMIT) return answer('limit');
      return answer(
        plan(store, clock, timezone, {
          ...cmd.input,
          id: crypto.randomUUID(),
          lastRun: null,
          lastStatus: null,
          nextRun: null,
          agentId,
          timezone,
        }),
      );
    }
    const row = list().find((r) => r.id === cmd.id);
    if (!row) return answer('missing');
    if (cmd.action === 'history') return answer(null, store.history(cmd.id));
    if (cmd.action === 'remove') store.remove(cmd.id);
    else {
      const changes = cmd.action === 'pause' ? { enabled: false } : cmd.input;
      const input = updateInput(row, changes);
      return answer(plan(store, clock, timezone, { ...row, ...input }));
    }
    return answer();
  };
}

function notifications(store: Store, options: Options) {
  function send(row: Routine, ok: boolean, text: string, request?: RequestId) {
    if (row.notify === 'always' || (!ok && row.notify === 'on-error'))
      options.notify(row.agentId, text || row.name, request);
  }
  function finish(request: RequestId, ok: boolean, text: string, feedback = false) {
    const match = store.lookup(request);
    if (!match) return;
    const { row, run } = match;
    if (!feedback) {
      if (run.status !== 'running') return;
      const status = ok ? 'done' : 'failed';
      store.transaction(() => {
        store.complete(run.id, status, text);
        if (row.lastRun === run.at) store.save({ ...row, lastStatus: status });
      });
    }
    send(row, ok, text, request);
  }
  function recover() {
    for (const row of store.pending()) {
      if (!row.requestId) continue;
      const request = RequestId.parse(row.requestId);
      const result = options.completed(request);
      if (result) finish(request, result.ok, result.text);
    }
  }
  return { send, finish, recover };
}

function missed(row: Routine, at: Date, startup: number) {
  return row.catchUp === 'skip' && at.getTime() < startup;
}

function scheduler(store: Store, options: Options, hooks: ReturnType<typeof notifications>) {
  const { clock, timezone } = options;
  let earliest = 0;
  let startup = 0;
  const dispatch = dispatcher(store, options, hooks.send);
  let timer: Timer | undefined;
  function advance() {
    timer?.cancel();
    const now = clock.now();
    const row = store.first();
    if (!row?.nextRun) return;
    const wait = Math.max(earliest, Date.parse(row.nextRun)) - now.getTime();
    if (wait <= 0 && dispatch(row, now, startup)) earliest = now.getTime() + GAP;
    timer = clock.setTimer(tick, Math.min(MAX_WAIT, Math.max(wait, 0)));
  }
  let aligned = false;
  function tick() {
    try {
      if (!aligned) {
        for (const row of store.inOtherZone(timezone)) plan(store, clock, timezone, row);
        aligned = true;
      }
      hooks.recover();
      advance();
    } catch {
      options.failed?.();
      timer?.cancel();
      timer = clock.setTimer(tick, 60000);
    }
  }
  return {
    start() {
      startup = clock.now().getTime();
      tick();
    },
    tick,
    close: () => timer?.cancel(),
  };
}

export function openRoutines(options: Options) {
  const store = repository(options.db);
  const execute = commandHandler(store, options);
  const hooks = notifications(store, options);
  const { start, tick, close } = scheduler(store, options, hooks);
  let started = false;
  return {
    command(agent: AgentId, cmd: RoutineCommand) {
      const result = execute(agent, cmd);
      if (started && cmd.action !== 'history' && cmd.action !== 'list') tick();
      return result;
    },
    start() {
      started = true;
      start();
    },
    close,
    finish: hooks.finish,
    onAgentDeleted: (id: AgentId) => {
      store.clear(id);
    },
  };
}

function updateInput(
  row: Routine,
  changes: Extract<RoutineCommand, { action: 'update' }>['input'],
) {
  const { name, schedule, prompt, notify, catchUp, enabled } = row;
  return RoutineInput.parse({
    name,
    schedule,
    prompt,
    notify,
    catchUp,
    enabled,
    ...changes,
  });
}
function dates(row: Routine, timezone: string, now: Date) {
  const job = schedule(row.schedule, timezone);
  const at = job?.previousRuns(1, new Date(now.getTime() + 1))[0] ?? now;
  const nextRun = job?.nextRun(now)?.toISOString() ?? null;
  return { at, nextRun };
}
function submit(
  store: Store,
  enqueue: Options['enqueue'],
  row: Routine,
  { at, skip }: { at: Date; skip: boolean },
) {
  return store.transaction(() => {
    const id = skip ? undefined : enqueue(row.agentId, row.prompt);
    store.record(row, at.toISOString(), skip ? 'skipped' : id ? 'running' : 'failed', id);
    return id;
  });
}

function dispatcher(
  store: Store,
  { timezone, enqueue, wake }: Options,
  send: ReturnType<typeof notifications>['send'],
) {
  return function dispatch(row: Routine, now: Date, startup: number) {
    const { at, nextRun } = dates(row, timezone, now);
    const late = now.getTime() - at.getTime();
    const skip = late >= CATCH_UP || missed(row, at, startup) || store.running(row.id);
    const request = submit(store, enqueue, { ...row, timezone, nextRun }, { at, skip: !!skip });
    if (request) {
      wake(row.agentId);
    } else if (!skip) send(row, false, '');
    return !!request;
  };
}
