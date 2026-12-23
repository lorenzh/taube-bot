import {
  computed,
  ChangeDetectionStrategy,
  Component,
  inject,
  ElementRef,
  viewChild,
  afterRenderEffect,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ChatStore, LiveApi } from '@taube-bot/chat/web-data-access';
import type RFB from '@novnc/novnc';
import { RouterLink } from '@angular/router';
import { LiveStore } from './live-store';

@Component({
  selector: 'ta-live-desktop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HlmButton, TranslocoPipe, RouterLink],
  templateUrl: './live-desktop.html',
  host: { class: 'flex min-h-0 flex-1 flex-col bg-background' },
})
export class LiveDesktop {
  protected readonly label = 'chat.live.';
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(LiveApi);
  private readonly chat = inject(ChatStore);
  private readonly screen = viewChild.required<ElementRef<HTMLElement>>('screen');
  private readonly retry = signal(0);
  protected readonly live = inject(LiveStore);
  private readonly allowed = computed(() => this.live.settings()?.takeover);
  protected readonly state = signal('connecting');
  protected readonly control = signal(false);
  protected readonly error = signal(false);

  constructor() {
    afterRenderEffect((cleanup) => {
      this.retry();
      const id = this.chat.agent()?.id;
      if (!id) return;
      const control = this.control() && this.allowed();
      const url = this.api.socket(id, 'desktop?mode=' + (control ? 'control' : 'view'));
      this.state.set('connecting');
      cleanup(this.connect(url, !!control));
    });
  }
  private connect(url: string, control: boolean) {
    const screen = this.screen().nativeElement;
    let active = true;
    let client: RFB | undefined;
    const closed = () => this.state.set('disconnected');
    const ready = () => this.state.set('connected');
    const timeout = setTimeout(() => {
      active = false;
      this.state.set('loadFailed');
    }, 12000);
    void import('@novnc/novnc')
      .then(({ default: Viewer }) => {
        if (!active) return;
        clearTimeout(timeout);
        client = new Viewer(screen, url);
        client.viewOnly = !control;
        client.scaleViewport = true;
        client.resizeSession = false;
        client.addEventListener('disconnect', closed);
        client.addEventListener('connect', ready);
      })
      .catch(() => {
        clearTimeout(timeout);
        if (active) this.state.set('loadFailed');
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      client?.removeEventListener('connect', ready);
      client?.removeEventListener('disconnect', closed);
      client?.disconnect();
    };
  }
  protected reload() {
    window.location.reload();
  }
  protected reconnect() {
    this.retry.update((n) => n + 1);
  }
  protected async fullscreen() {
    try {
      this.error.set(false);
      if (document.fullscreenElement) await document.exitFullscreen();
      else await this.host.nativeElement.requestFullscreen();
    } catch {
      this.error.set(true);
    }
  }
}
