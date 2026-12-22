import { agentContainerName } from '@taube-bot/platform/launcher-contracts';
import type { LauncherClient, ExecSession } from '@taube-bot/platform/launcher-client';
import type { AgentId } from '@taube-bot/shared/contracts';
import type { WSContext } from 'hono/ws';
import type { LiveSettings } from './settings';
import { liveWire } from './wire';

export type Mode = 'terminal' | 'view' | 'control';
export interface Connection {
  agent: AgentId;
  session: string;
  tab: number;
  mode: Mode;
  settings: LiveSettings;
  launcher: Pick<LauncherClient, 'exec'>;
  fresh: () => boolean;
  authorized: () => Promise<boolean>;
  touch: () => void;
}
function args({ mode, settings }: Connection) {
  return mode === 'terminal'
    ? ['/usr/local/bin/bun', '--no-env-file', '/usr/local/lib/taube-bot/live-terminal.mjs']
    : [
        '/usr/local/bin/taube-live',
        'desktop',
        mode,
        settings.resolution,
        String(settings.idleMinutes),
      ];
}
async function terminate(session: ExecSession, terminal: boolean, cancel: AbortController) {
  if (terminal)
    await Promise.race([session.input('close\n').catch(() => undefined), Bun.sleep(250)]);
  cancel.abort();
  void session.kill('TERM').catch(() => undefined);
  setTimeout(() => void session.kill('KILL').catch(() => undefined), 2500).unref();
}
export class Bridge {
  private peer?: WSContext | undefined;
  private session?: ExecSession;
  private queued = '';
  private closed = false;
  private writing = false;
  private detached?: ReturnType<typeof setTimeout>;
  private readonly cancel = new AbortController();
  private readonly wire;
  private readonly opening = setTimeout(() => this.stop(), 30000);
  private readonly check = setInterval(() => void this.heartbeat(), 5000);
  private ping = Date.now();
  private started = false;

  constructor(
    readonly options: Connection,
    private readonly end: () => void,
  ) {
    this.wire = liveWire(options.mode !== 'terminal', (data) =>
      this.peer?.send(typeof data === 'string' ? data : new Uint8Array(data)),
    );
  }
  stop() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.opening);
    clearTimeout(this.detached);
    clearInterval(this.check);
    if (this.session) {
      void terminate(this.session, this.options.mode === 'terminal', this.cancel);
    }
    this.end();
    this.peer?.close(1000);
  }
  private async heartbeat() {
    try {
      if (!(await this.options.authorized())) return this.stop();
      if (this.closed) return;
      if (this.peer) this.options.touch();
      if (this.options.mode === 'terminal' && Date.now() - this.ping >= 25000) {
        this.enqueue('ping\n');
        this.ping = Date.now();
      }
    } catch {
      this.stop();
    }
  }
  private async flush() {
    if (this.writing || !this.session || !this.wire.ready() || this.closed) return;
    this.writing = true;
    try {
      while (this.queued && !this.closed) {
        if (!this.options.fresh()) return this.stop();
        const batch = this.queued;
        this.queued = '';
        if (!(await this.session.input(batch)).ok) this.stop();
      }
    } catch {
      this.stop();
    } finally {
      this.writing = false;
    }
  }
  private enqueue(chunk: string) {
    if (this.closed) return;
    if (this.queued.length + chunk.length > 262144) return this.stop();
    this.queued += chunk;
    void this.flush();
  }
  private async run() {
    const options = this.options;
    const launched = await options.launcher.exec(
      agentContainerName(options.agent),
      { tty: true, cwd: '/', argv: args(options) },
      { signal: this.cancel.signal },
    );
    if (!launched.ok) return this.stop();
    this.session = launched.value;
    if (this.closed) {
      return terminate(this.session, options.mode === 'terminal', this.cancel);
    }
    for await (const frame of this.session.frames) {
      if (frame.type !== 'output' || this.closed) break;
      if (!options.fresh()) return this.stop();
      this.wire.feed(frame.data);
      if (this.wire.ready()) {
        clearTimeout(this.opening);
        void this.flush();
      }
    }
    this.stop();
  }
  attach(socket: WSContext) {
    clearTimeout(this.detached);
    const old = this.peer;
    this.peer = socket;
    old?.close(4001);
    if (this.started) return;
    this.started = true;
    void this.run().catch(() => this.stop());
  }
  detach(socket: WSContext) {
    if (this.peer !== socket) return;
    this.peer = undefined;
    if (this.options.mode !== 'terminal') this.stop();
    else this.detached = setTimeout(() => this.stop(), 45000);
  }
  receive(socket: WSContext, data: string | ArrayBuffer) {
    if (this.peer !== socket) return;
    try {
      if (!this.options.fresh()) return this.stop();
      this.enqueue(this.wire.encode(data));
    } catch {
      this.stop();
    }
  }
}
