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

const reply = (client: RelayClient, value: unknown) => client.send(JSON.stringify(value));
const fail = (client: RelayClient, id: number, code: number, message: string) =>
  reply(client, { id, error: { code, message } });

function parse<T>(schema: z.ZodType<T>, frame: string): T | undefined {
  try {
    return schema.safeParse(JSON.parse(frame)).data;
  } catch {
    return undefined;
  }
}

class Relay {
  private readonly queue: RelayClient[] = [];
  private readonly pending = new Map<number, Pending>();
  private readonly sessions = new Map<RelayClient, Set<string>>();
  private control = false;
  private nextId = 1;

  constructor(private readonly deps: RelayDeps) {}

  connect(client: RelayClient): void {
    this.queue.push(client);
    if (this.queue.length === 1) this.greet();
  }

  disconnect(client: RelayClient): void {
    const wasActive = client === this.active();
    const index = this.queue.indexOf(client);
    if (index !== -1) this.queue.splice(index, 1);
    this.release(client);
    if (wasActive) this.greet();
  }

  fromClient(client: RelayClient, frame: string): void {
    const command = parse(Command, frame);
    if (command) this.handle(client, command);
    else client.close();
  }

  fromBrowser(frame: string): void {
    const parsed = parse(Answer, frame);
    if (parsed?.id !== undefined) return this.answer(frame, parsed.id);
    const first = this.active();
    if (parsed && first) first.send(frame);
  }

  setControl(held: boolean): void {
    if (held === this.control) return;
    this.control = held;
    const first = this.active();
    if (first) reply(first, { method: 'TaubeLive.control', params: { held } });
  }

  clients(): number {
    return this.queue.length;
  }

  private active(): RelayClient | undefined {
    return this.queue[0];
  }

  private greet(): void {
    const first = this.active();
    if (first) reply(first, { method: 'TaubeLive.ready', params: { control: this.control } });
  }

  private forward(client: RelayClient | undefined, command: Command): void {
    const id = this.nextId++;
    this.pending.set(id, { client, id: command.id, method: command.method });
    this.deps.toBrowser(JSON.stringify({ ...command, id }));
  }

  private release(client: RelayClient): void {
    for (const sessionId of this.sessions.get(client) ?? []) {
      this.forward(undefined, { id: 0, method: 'Target.detachFromTarget', params: { sessionId } });
    }
    this.sessions.delete(client);
  }

  private handle(client: RelayClient, command: Command): void {
    if (client !== this.active()) return fail(client, command.id, ERROR_CODE.busy, BUSY);
    if (command.method === 'TaubeLive.status') {
      const result = { control: this.control, viewers: this.deps.viewers() };
      return reply(client, { id: command.id, result });
    }
    if (this.control) return fail(client, command.id, ERROR_CODE.control, MANUAL_CONTROL);
    this.forward(client, command);
  }

  private answer(frame: string, id: number): void {
    const entry = this.pending.get(id);
    this.pending.delete(id);
    if (!entry?.client || !this.queue.includes(entry.client)) return;
    const sessionId = parse(Answer, frame)?.result?.sessionId;
    if (entry.method === 'Target.attachToTarget' && sessionId) {
      const known = this.sessions.get(entry.client) ?? new Set<string>();
      this.sessions.set(entry.client, known.add(sessionId));
    }
    const value = JSON.parse(frame) as Record<string, unknown>;
    reply(entry.client, { ...value, id: entry.id });
  }
}

export type CdpRelay = Pick<
  Relay,
  'connect' | 'disconnect' | 'fromClient' | 'fromBrowser' | 'setControl' | 'clients'
>;

export function createCdpRelay(deps: RelayDeps): CdpRelay {
  return new Relay(deps);
}
