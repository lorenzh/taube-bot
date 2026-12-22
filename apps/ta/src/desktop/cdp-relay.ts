import * as z from 'zod';
import { BUSY, MANUAL_CONTROL } from './desktop.constants';

// Between Chromium's single CDP pipe and the `ta browser` clients on cdp.sock. One
// client is active at a time, the others wait in order; IDs are remapped so a late
// answer never reaches the wrong client. While the owner controls the desktop, every
// command is answered with `desktop.manual-control` and never reaches the browser.

export interface RelayClient {
  send(frame: string): void;
  close(): void;
}

export interface RelayDeps {
  toBrowser(frame: string): void;
  viewers(): number;
}

const Command = z.object({
  id: z.number().int().nonnegative(),
  method: z.string().min(1),
  params: z.unknown().optional(),
  sessionId: z.string().optional(),
});
type Command = z.infer<typeof Command>;

const Answer = z.looseObject({
  id: z.number().int().optional(),
  result: z.looseObject({ sessionId: z.string().optional() }).optional(),
});

const ERROR_CODE = { control: -32001, busy: -32002 } as const;

interface Pending {
  readonly client: RelayClient | undefined;
  readonly id: number;
  readonly method: string;
}

function parse<T>(schema: z.ZodType<T>, frame: string): T | undefined {
  try {
    return schema.safeParse(JSON.parse(frame)).data;
  } catch {
    return undefined;
  }
}

export function createCdpRelay(deps: RelayDeps) {
  const queue: RelayClient[] = [];
  const pending = new Map<number, Pending>();
  const sessions = new Map<RelayClient, Set<string>>();
  let control = false;
  let nextId = 1;

  const active = () => queue[0];
  const reply = (client: RelayClient, value: unknown) => client.send(JSON.stringify(value));
  const fail = (client: RelayClient, id: number, code: number, message: string) =>
    reply(client, { id, error: { code, message } });

  function forward(client: RelayClient | undefined, command: Command): void {
    const id = nextId++;
    pending.set(id, { client, id: command.id, method: command.method });
    deps.toBrowser(JSON.stringify({ ...command, id }));
  }

  function greet(): void {
    const first = active();
    if (first) reply(first, { method: 'TaubeLive.ready', params: { control } });
  }

  function release(client: RelayClient): void {
    for (const sessionId of sessions.get(client) ?? []) {
      forward(undefined, { id: 0, method: 'Target.detachFromTarget', params: { sessionId } });
    }
    sessions.delete(client);
  }

  function handle(client: RelayClient, command: Command): void {
    if (client !== active()) return fail(client, command.id, ERROR_CODE.busy, BUSY);
    if (command.method === 'TaubeLive.status') {
      return reply(client, { id: command.id, result: { control, viewers: deps.viewers() } });
    }
    if (control) return fail(client, command.id, ERROR_CODE.control, MANUAL_CONTROL);
    forward(client, command);
  }

  function answer(frame: string, id: number): void {
    const entry = pending.get(id);
    pending.delete(id);
    if (!entry?.client || !queue.includes(entry.client)) return;
    const value = JSON.parse(frame) as Record<string, unknown>;
    const sessionId = parse(Answer, frame)?.result?.sessionId;
    if (entry.method === 'Target.attachToTarget' && sessionId) {
      sessions.set(entry.client, (sessions.get(entry.client) ?? new Set()).add(sessionId));
    }
    reply(entry.client, { ...value, id: entry.id });
  }

  return {
    connect(client: RelayClient): void {
      queue.push(client);
      if (queue.length === 1) greet();
    },
    disconnect(client: RelayClient): void {
      const wasActive = client === active();
      const index = queue.indexOf(client);
      if (index !== -1) queue.splice(index, 1);
      release(client);
      if (wasActive) greet();
    },
    fromClient(client: RelayClient, frame: string): void {
      const command = parse(Command, frame);
      if (command) handle(client, command);
      else client.close();
    },
    fromBrowser(frame: string): void {
      const parsed = parse(Answer, frame);
      if (parsed?.id !== undefined) return answer(frame, parsed.id);
      const first = active();
      if (parsed && first) first.send(frame);
    },
    setControl(held: boolean): void {
      if (held === control) return;
      control = held;
      const first = active();
      if (first) reply(first, { method: 'TaubeLive.control', params: { held } });
    },
    clients: () => queue.length,
  };
}

export type CdpRelay = ReturnType<typeof createCdpRelay>;
