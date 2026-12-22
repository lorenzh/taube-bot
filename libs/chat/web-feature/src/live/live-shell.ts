import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  input,
  afterRenderEffect,
  viewChild,
  ElementRef,
  ViewEncapsulation,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { ChatStore, LiveApi } from '@taube-bot/chat/web-data-access';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { controlKey, shortcuts, sizeFrame } from './terminal-keys';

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
  selector: 'ta-live-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, TranslocoPipe],
  templateUrl: './live-shell.html',
  styleUrl: './live-terminal.css',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'flex min-h-0 flex-1 flex-col' },
})
export class LiveShell {
  protected readonly label = 'chat.live.';
  private readonly api = inject(LiveApi);
  private readonly chat = inject(ChatStore);
  private readonly screen = viewChild.required<ElementRef<HTMLElement>>('screen');
  private readonly retry = signal(0);
  private terminal?: Terminal;
  readonly tab = input.required<number>();
  protected readonly ctrl = signal(false);
  protected readonly shortcuts = shortcuts;
  protected readonly state = signal('connecting');

  constructor() {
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
      const observer = new ResizeObserver(() => {
        if (host.clientWidth > 0 && host.clientHeight > 0) fit.fit();
      });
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
      if (terminal.element?.clientWidth) terminal.focus();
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
}
