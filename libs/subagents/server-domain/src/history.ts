import type { TurnsSnapshot } from '@losoft/taube/contract';
import type { RecordRow } from '@taube-bot/subagents/server-data';
import type { Setup } from './ports';
import { scoped } from './record';

type Turn = TurnsSnapshot['turns'][number];
const safeField = (value: unknown) =>
  typeof value === 'string' && /^[a-z_-]{1,32}$/i.test(value) ? value : '';

/** Project events on a small allow-list. Raw tool inputs and outputs stay in the container. */
function project(turn: Turn) {
  const tools = (turn.events ?? []).flatMap((event) => {
    if (event.type !== 'tool') return [];
    const kind = safeField(event.kind) || 'tool';
    return [{ title: kind, kind, status: safeField(event.status) }];
  });
  return {
    prompt: turn.prompt,
    response: turn.response,
    tools: tools.slice(0, 100),
    omitted: Math.max(0, tools.length - 100),
  };
}
export async function history(taube: Setup['taube'], row: RecordRow) {
  const snapshot = await taube.readTurns(scoped(row));
  if (!snapshot.ok || !snapshot.value.available || snapshot.value.sessionId !== row.id) return null;
  return snapshot.value.turns.map(project);
}
