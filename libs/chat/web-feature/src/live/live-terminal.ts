import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  afterRenderEffect,
  viewChild,
  ElementRef,
  ViewEncapsulation,
  DestroyRef,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { ChatStore, LiveApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { controlKey, nextTab, shortcuts, sizeFrame } from './terminal-keys';

function send(socket: WebSocket, data: string) {
  if (socket.readyState !== WebSocket.OPEN) return;
  let chunk = '';
  for (const ch of data) {
    chunk += ch;
    if (chunk.length >= 16000) {
      socket.send(chunk);
      chunk = '';
    }
  }
  if (chunk) socket.send(chunk);
}

@Component({
  selector: 'ta-live-terminal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './live-terminal.html',
  styleUrl: './live-terminal.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class LiveTerminal {
  protected readonly label = 'chat.live.';
  private readonly api = inject(LiveApi);
  private readonly chat = inject(ChatStore);
  private readonly screen = viewChild.required<ElementRef<HTMLElement>>('screen');
  private readonly controller = new AbortController();
  private readonly retry = signal(0);
  private terminal?: Terminal;
  protected readonly tabs = signal([1]);
  protected readonly tab = signal<number | null>(1);
  protected readonly next = computed(() => nextTab(this.tabs()));
  protected readonly ctrl = signal(false);
  protected readonly shortcuts = shortcuts;
  protected readonly failed = signal(false);
  protected readonly state = signal('connecting');
  protected readonly closing = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    afterRenderEffect((cleanup) => {
      this.retry();
      const id = this.chat.agent()?.id;
      const tab = this.tab();
      if (!tab || !id) return;
      this.ctrl.set(false);
      this.state.set('connecting');
      const host = this.screen().nativeElement;
      const terminal = new Terminal({ fontSize: 13, cursorBlink: true, allowProposedApi: false });
      this.terminal = terminal;
      const fit = new FitAddon();
      terminal.loadAddon(fit);
      terminal.open(host);
      const socket = new WebSocket(this.api.socket(id, 'terminal?tab=' + tab));
      this.bind(terminal, socket);
      const observer = new ResizeObserver(() => fit.fit());
      observer.observe(host);
      cleanup(() => {
        observer.disconnect();
        socket.onclose = null;
        socket.onmessage = null;
        socket.onopen = null;
        socket.close();
        terminal.dispose();
      });
    });
  }

  private bind(terminal: Terminal, socket: WebSocket) {
    const resize = () => {
      if (socket.readyState === WebSocket.OPEN)
        socket.send(sizeFrame(terminal.cols, terminal.rows));
    };
    socket.onopen = () => {
      this.state.set('connected');
      resize();
      terminal.focus();
    };
    socket.onclose = () => this.state.set('disconnected');
    socket.onmessage = ({ data }) => terminal.write(data);
    terminal.onResize(resize);
    terminal.onData((data) => {
      send(socket, this.ctrl() ? controlKey(data) : data);
      this.ctrl.set(false);
    });
  }
  protected input(data: string) {
    this.terminal?.focus();
    if (data) this.terminal?.input(data);
  }
  protected reconnect() {
    this.retry.update((n) => n + 1);
  }
  protected add() {
    const tab = this.next();
    if (!tab) return;
    this.tabs.update((tabs) => [...tabs, tab]);
    this.tab.set(tab);
  }
  protected async close() {
    const id = this.chat.agent()?.id;
    const tab = this.tab();
    if (!tab || !id) return;
    this.closing.set(true);
    this.failed.set(false);
    try {
      await this.api.close(id, tab, this.controller.signal);
      this.tabs.update((tabs) => tabs.filter((t) => t !== tab));
      this.tab.set(this.tabs()[0] ?? null);
    } catch {
      this.failed.set(true);
    } finally {
      this.closing.set(false);
    }
  }
}
