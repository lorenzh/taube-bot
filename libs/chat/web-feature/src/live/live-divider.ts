import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { LiveStore } from './live-store';

@Component({
  selector: 'ta-live-divider',
  imports: [TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
    role="separator"
    [attr.aria-orientation]="orientation"
    aria-controls="chat-column"
    tabindex="0"
    [attr.aria-label]="'chat.live.resize' | transloco"
    aria-valuemin="36"
    aria-valuemax="64"
    [attr.aria-valuenow]="live.width()"
    class="absolute inset-y-0 -left-2 z-10 hidden w-4 cursor-col-resize touch-none items-center justify-center focus-visible:ring-2 lg:flex"
    (keydown.arrowleft)="step(-2, $event)"
    (keydown.arrowright)="step(2, $event)"
    (pointerdown)="start($event)"
    (pointermove)="move($event)"
  >
    <span class="h-14 w-1 rounded-full bg-muted-foreground"></span>
  </div>`,
})
export class LiveDivider {
  protected readonly live = inject(LiveStore);
  protected readonly orientation = 'vertical';
  protected step(amount: number, event: Event) {
    event.preventDefault();
    this.live.resize(this.live.width() + amount);
  }
  protected start(event: PointerEvent) {
    if (event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  protected move(event: PointerEvent) {
    if ((event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId))
      this.live.resize((event.clientX * 100) / document.documentElement.clientWidth);
  }
}
