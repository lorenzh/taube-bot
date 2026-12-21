import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight } from '@ng-icons/lucide';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { ChildBody } from './child-body';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import type { Subagent } from '@taube-bot/chat/contracts';
import { SubagentApi } from '@taube-bot/chat/web-data-access';

import { of, startWith, switchMap } from 'rxjs';

export function duration(row: Subagent) {
  const seconds = Math.max(
    0,
    Math.floor(
      ((row.endedAt ? Date.parse(row.endedAt) : Date.now()) - Date.parse(row.startedAt)) / 1000,
    ),
  );
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

@Component({
  selector: 'ta-child-view',
  providers: [provideIcons({ lucideChevronRight })],
  imports: [NgIcon, HlmButton, ChildBody, TranslocoPipe],
  templateUrl: './child-view.html',
  host: { class: 'block min-w-0 wrap-anywhere' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildView {
  readonly agent = input.required<string>();
  readonly name = input('');
  readonly id = input.required<string>();
  readonly card = input<Subagent | null>(null);
  protected readonly expanded = signal(false);
  protected readonly busy = signal(false);
  protected readonly failure = signal(false);
  private readonly api = inject(SubagentApi);
  private readonly refresh = signal(0);
  private readonly preview = computed(() => !!this.card());
  private readonly query = computed(() => ({
    agent: this.agent(),
    id: this.id(),
    open: !this.preview() || this.expanded(),
    revision: this.refresh(),
  }));
  protected readonly detail = toSignal(
    toObservable(this.query).pipe(
      switchMap(({ agent, id, open }) =>
        open
          ? this.api.detail(agent, id, this.preview()).pipe(startWith(undefined))
          : of(undefined),
      ),
    ),
  );
  protected readonly row = computed(() => this.detail()?.row ?? this.card());
  protected readonly duration = duration;

  protected async stop() {
    this.busy.set(true);
    this.failure.set(!(await this.api.stop(this.agent(), this.id())));
    this.busy.set(false);
    this.refresh.update((n) => n + 1);
  }
}
