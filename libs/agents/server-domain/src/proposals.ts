import {
  TAUBE_AGENT_ID,
  type Proposal,
  ProposalChange,
  type ProposalDecision,
} from '@taube-bot/agents/contracts';
import { proposalRepository } from '@taube-bot/agents/server-data';
import type { Database } from '@taube-bot/platform/db';
import type { Clock } from '@taube-bot/platform/server-kit';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { AgentsService } from './agents-service';

export interface Decision extends Proposal {
  decision: ProposalDecision;
  line: string;
}
interface Options {
  db: Database;
  agents: AgentsService;
  clock: Clock;
  notify(name: string): void;
  record(value: Decision): void;
}
type Store = ReturnType<typeof proposalRepository>;

function target(change: ProposalChange) {
  if (change.action === 'agents-create') return change.fields.name;
  return 'agentId' in change ? change.agentId : 'Taube';
}
/** Only fixed labels, numeric IDs and decisions reach the system prompt. */
const line = (row: Proposal, decision: ProposalDecision) =>
  'Proposal #' + row.id + ' (' + row.change.action + '): ' + decision + '.';

function apply(
  agents: AgentsService,
  store: Store,
  change: Exclude<ProposalChange, { action: 'agents-delete' }>,
) {
  switch (change.action) {
    case 'agents-create':
      return agents.create(change.fields).ok;
    case 'agents-update':
      return agents.update(change.agentId, change.fields).ok;
    case 'global-instructions':
      store.save({ ...store.globals(), instruction: change.text });
      return true;
    case 'global-setup':
      store.save({ ...store.globals(), setupScript: change.text });
      return true;
  }
}

function decisions({ db, clock, agents, record }: Options, store: Store) {
  const busy = new Set<number>();
  return async (id: number, decision: ProposalDecision) => {
    const row = store.get(id);
    if (!row || busy.has(id)) return false;
    busy.add(id);
    try {
      const change = ProposalChange.parse(row.change);
      const commit = () => {
        if (!store.close(id, decision, clock.now().toISOString()))
          throw Error('Proposal already decided');
        record({ id, change, createdAt: row.createdAt, decision, line: line(row, decision) });
      };
      // The async hooks finish before the repository commits deletion and the decision together.
      if (change.action === 'agents-delete' && decision === 'accepted')
        return (await agents.delete(change.agentId, commit)).ok;
      return db.transaction(() => {
        if (
          decision === 'accepted' &&
          change.action !== 'agents-delete' &&
          !apply(agents, store, change)
        )
          return false;
        commit();
        return true;
      });
    } finally {
      busy.delete(id);
    }
  };
}

export function openProposals(options: Options) {
  const store = proposalRepository(options.db);
  return {
    list: (offset = 0) => store.list(offset),
    globals: store.globals,
    save: store.save,
    decide: decisions(options, store),
    submit(change: ProposalChange) {
      const { id } = store.insert(change, options.clock.now().toISOString());
      options.notify(target(change));
      return { id, message: 'Proposal #' + id + ' awaits confirmation' };
    },
    report(agent: AgentId) {
      if (agent !== TAUBE_AGENT_ID) return undefined;
      const rows = store.reports();
      if (!rows.length) return undefined;
      const text = rows
        .flatMap((row) => (row.decision ? [line(row, row.decision)] : []))
        .join('\n');
      return { text, delivered: () => store.delivered(rows.map((row) => row.id)) };
    },
  };
}
export type Proposals = ReturnType<typeof openProposals>;

export const readGlobalFiles = (db: Database) => proposalRepository(db).globals();
