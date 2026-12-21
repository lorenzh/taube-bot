import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RoutineAnswer, type RoutineCommand } from '@taube-bot/routines/contracts';
import { AgentId, TimeZone } from '@taube-bot/shared/contracts';
import { firstValueFrom, timeout, type Observable } from 'rxjs';
import * as z from 'zod';
import { injectOnline } from './online';

const AGENTS = z.array(z.object({ id: AgentId, name: z.string() }));
const TIMEOUT = 15000;
const dates = z.iso.datetime();
const answerSchema = RoutineAnswer.extend({
  timezone: TimeZone,
  routines: RoutineAnswer.shape.routines.element
    .extend({ lastRun: dates.nullable(), nextRun: dates.nullable() })
    .array(),
  history: RoutineAnswer.shape.history.element.extend({ at: dates }).array(),
});

@Injectable()
export class RoutineApi {
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly online = injectOnline();
  readonly busy = signal(false);
  readonly error = signal('');
  clearScheduleError() {
    if (this.error() === 'routines.errors.schedule') this.error.set('');
  }
  readonly agents = signal<z.infer<typeof AGENTS>>([]);
  readonly selected = signal('');
  readonly data = signal<RoutineAnswer | null>(null);

  private read(request: Observable<unknown>) {
    return firstValueFrom(request.pipe(timeout(TIMEOUT), takeUntilDestroyed(this.destroy)));
  }

  private async loadAgents() {
    const agents = AGENTS.parse(await this.read(this.http.get('/api/agents')));
    this.agents.set(agents);
    return agents[0]?.id ?? '';
  }

  async send(command: RoutineCommand, agent = this.selected()) {
    if (this.busy() || !this.online()) return false;
    this.busy.set(true);
    this.error.set('');
    try {
      if (!agent) agent = await this.loadAgents();
      if (!agent) return false;
      if (agent !== this.selected()) {
        this.selected.set(agent);
        this.data.set(null);
      }
      const path = '/api/routines/' + encodeURIComponent(agent);
      const response = answerSchema.parse(await this.read(this.http.post(path, command)));
      this.data.set(response);
      if (response.error) this.error.set('routines.errors.' + response.error);
      return !response.error;
    } catch {
      this.error.set('routines.errors.unavailable');
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
