import type { Database } from '@taube-bot/platform/db';
import type { Clock, Logger } from '@taube-bot/platform/server-kit';
import type { TaubeClient } from '@taube-bot/platform/taube';
import type { AgentId, TaubeSessionId } from '@taube-bot/shared/contracts';
import type { RecordRow, openRecords } from '@taube-bot/subagents/server-data';
export interface Setup {
  db: Database;
  taube: Pick<
    TaubeClient,
    | 'watchSessions'
    | 'listSessions'
    | 'watchDeltas'
    | 'readTurns'
    | 'waitForSession'
    | 'stopSession'
  >;
  clock: Clock;
  logger: Logger;
  activity(agent: AgentId, id: TaubeSessionId, active: boolean): void;
  feedback(row: RecordRow): void;
  chain(agent: AgentId, parent: string | null): number | null;
  timeoutMs?: number;
}
export interface Context extends Setup {
  agent: AgentId;
  records: ReturnType<typeof openRecords>;
  signal: AbortSignal;
}
