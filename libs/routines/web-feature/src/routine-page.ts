import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { provideTranslocoScope, TranslocoPipe } from '@jsverse/transloco';
import type { Routine, RoutineCommand } from '@taube-bot/routines/contracts';
import { HlmButton } from '@taube-bot/shared/helm/button';
import { SelectRow } from '@taube-bot/shared/ui';
import { RoutineApi } from './routine-api';
import { RoutineCard } from './routine-card';
import { RoutineForm } from './routine-form';

@Component({
  selector: 'ta-routine-page',
  imports: [HlmButton, RouterLink, TranslocoPipe, SelectRow, RoutineCard, RoutineForm],
  providers: [
    RoutineApi,
    provideTranslocoScope({
      scope: 'routines',
      loader: {
        de: () => import('./de').then((m) => m.de),
        en: () => import('./en').then((m) => m.en),
      },
    }),
  ],
  templateUrl: './routine-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoutinePage {
  protected readonly api = inject(RoutineApi);
  protected readonly serverArea = { area: 'server' };
  protected readonly agents = computed(() =>
    this.api.agents().map((a) => ({ label: a.name, value: a.id, description: a.id })),
  );
  protected readonly history = signal('');
  protected readonly draft = signal<Routine | null | undefined>(undefined);
  protected readonly locked = computed(() => this.api.busy() || !this.api.online());
  constructor() {
    this.load();
  }
  protected load(agent = this.api.selected()) {
    this.history.set('');
    void this.api.send({ action: 'list' }, agent);
  }
  protected close() {
    this.draft.set(undefined);
    this.api.error.set('');
  }
  protected async run(command: RoutineCommand) {
    const ok = await this.api.send(command);
    this.history.set(ok && command.action === 'history' ? command.id : '');
    if (ok) this.close();
  }
}
